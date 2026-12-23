import express from "express";
import path from "path";
import fs from "fs";
import { GoogleGenAI, Type } from "@google/genai";
import dotenv from "dotenv";
import { initializeApp, getApps } from "firebase/app";
import { getFirestore, collection, doc, getDoc, getDocs, setDoc, updateDoc, deleteDoc, increment } from "firebase/firestore";
import https from "https";
import crypto from "crypto";
import { fileURLToPath } from "url";

dotenv.config();

// Native HTTPS POST helper for compatibility across all Node versions (especially on Vercel)
function safeHttpPost(
  urlStr: string,
  headers: Record<string, string>,
  bodyObj: any
): Promise<{ ok: boolean; status: number; text: string; json: <T = any>() => T | null }> {
  return new Promise((resolve, reject) => {
    try {
      const url = new URL(urlStr);
      const postData = JSON.stringify(bodyObj);
      
      const options = {
        hostname: url.hostname,
        path: url.pathname + url.search,
        method: "POST",
        headers: {
          ...headers,
          "Content-Type": "application/json",
          "Content-Length": Buffer.byteLength(postData),
        },
        timeout: 10000, // 10 seconds timeout
      };

      const req = https.request(options, (res) => {
        let responseBody = "";
        res.setEncoding("utf8");
        res.on("data", (chunk) => {
          responseBody += chunk;
        });
        res.on("end", () => {
          const status = res.statusCode || 500;
          resolve({
            ok: status >= 200 && status < 300,
            status,
            text: responseBody,
            json: <T = any>() => {
              try {
                return JSON.parse(responseBody) as T;
              } catch (e) {
                return null;
              }
            }
          });
        });
      });

      req.on("error", (err) => {
        reject(err);
      });

      req.on("timeout", () => {
        req.destroy();
        reject(new Error("Request timed out after 10 seconds"));
      });

      req.write(postData);
      req.end();
    } catch (err) {
      reject(err);
    }
  });
}

const app = express();
const PORT = parseInt(process.env.PORT || "3000", 10);

// Set up CORS to allow requests from external origins (e.g. Vercel)
// Restrict authenticated sign-in routes (/api/auth/*) to same-origin / configured APP_URL instead of wildcard *
app.use((req, res, next) => {
  const isAuthRoute = req.path.startsWith("/api/auth/") || req.path.startsWith("/api/ai-tokens/");
  if (isAuthRoute) {
    const origin = typeof req.headers.origin === "string" ? req.headers.origin : "";
    const hostHeader = (req.headers["x-forwarded-host"] || req.headers.host || "")
      .toString()
      .split(",")[0]
      .trim()
      .toLowerCase();
    const configuredAppUrl = (process.env.APP_URL || "").trim().replace(/\/+$/, "").toLowerCase();
    let originAllowed = false;
    if (origin) {
      try {
        const parsedOrigin = new URL(origin);
        const originHost = parsedOrigin.host.toLowerCase();
        const normalizedOrigin = origin.replace(/\/+$/, "").toLowerCase();
        if ((hostHeader && originHost === hostHeader) || (configuredAppUrl && normalizedOrigin === configuredAppUrl)) {
          originAllowed = true;
        }
      } catch {
        originAllowed = false;
      }
    }
    if (originAllowed && origin) {
      res.header("Access-Control-Allow-Origin", origin);
      res.header("Vary", "Origin");
    }
  } else {
    res.header("Access-Control-Allow-Origin", "*");
  }
  res.header("Access-Control-Allow-Methods", "GET,PUT,POST,DELETE,OPTIONS");
  res.header("Access-Control-Allow-Headers", "Content-Type, Authorization, X-AI-Token, Content-Length, X-Requested-With");

  if (req.method === "OPTIONS") {
    return res.sendStatus(200);
  }
  next();
});

// Set up JSON parsing with higher limit for base64 images
app.use(express.json({ limit: "10mb" }));
app.use(express.urlencoded({ limit: "10mb", extended: true }));

// Initialize Gemini SDK lazily to prevent crash on startup if key is missing
let aiClient: GoogleGenAI | null = null;

function getAiClient() {
  if (!aiClient) {
    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey) {
      throw new Error("GEMINI_API_KEY environment variable is required");
    }
    aiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          "User-Agent": "aistudio-build",
        },
      },
    });
  }
  return aiClient;
}

// Helper to handle robust content generation with retry and model fallback
async function generateContentWithRetry(params: {
  contents: any;
  config: any;
}) {
  const modelsToTry = [
    "gemini-3.5-flash",
    "gemini-3.1-flash-lite",
    "gemini-flash-latest"
  ];

  let lastError: any = null;

  for (const model of modelsToTry) {
    let retries = 2; // 3 total attempts per model
    let delay = 1000;

    for (let attempt = 1; attempt <= retries + 1; attempt++) {
      try {
        console.log(`[Gemini] Attempting generation with model "${model}" (attempt ${attempt}/${retries + 1})...`);
        const ai = getAiClient();
        const response = await ai.models.generateContent({
          model,
          contents: params.contents,
          config: params.config,
        });

        if (response && response.text) {
          console.log(`[Gemini] Success using model "${model}"`);
          return response;
        }
        throw new Error("Empty response from Gemini API");
      } catch (error: any) {
        lastError = error;
        const statusCode = error.status || error.statusCode || (error.message && error.message.includes("503") ? 503 : null);
        console.warn(`[Gemini] Model "${model}" failed (attempt ${attempt}): ${error.message} (status: ${statusCode})`);

        // Don't retry if it is a client-side bad request (400)
        // Keep retrying other models if the model itself was not found (404)
        if (statusCode && statusCode >= 400 && statusCode < 500 && statusCode !== 404) {
          throw error;
        }

        if (attempt <= retries) {
          console.log(`[Gemini] Retrying in ${delay}ms...`);
          await new Promise((resolve) => setTimeout(resolve, delay));
          delay *= 2;
        }
      }
    }
  }

  throw lastError || new Error("Failed to generate content after trying multiple models");
}

// API endpoint to parse slip/receipt image
app.post("/api/parse-slip", async (req, res) => {
  try {
    const { imageBase64, mimeType } = req.body;

    if (!imageBase64 || !mimeType) {
      return res.status(400).json({ error: "Missing imageBase64 or mimeType" });
    }

    const imagePart = {
      inlineData: {
        mimeType: mimeType,
        data: imageBase64,
      },
    };

    const textPart = {
      text: `Analyze the provided bank transfer slip (สลิปธนาคาร) or store receipt/bill (ใบเสร็จ/บิล).
Extract the details of the transaction and classify it accurately.
Identify:
1. Transaction Type: 'expense' (รายจ่าย) or 'income' (รายรับ). Most receipts are expenses. If it's a bank slip and it's a transfer OUT (โอนเงินออก), it's an expense. If it's a transfer IN (โอนเงินเข้า), it's an income.
2. Total Amount: in THB (number only).
3. Category: Choose the most appropriate Thai category from:
   - 'อาหารและเครื่องดื่ม' (Food & Beverage)
   - 'ช้อปปิ้งและของใช้' (Shopping & Goods)
   - 'การเดินทางและยานพาหนะ' (Transportation)
   - 'ค่าสาธารณูปโภค' (Utilities - water, electricity, internet, phone)
   - 'ความบันเทิง' (Entertainment)
   - 'สุขภาพและความงาม' (Health & Beauty)
   - 'ที่อยู่อาศัย' (Housing)
   - 'เงินเดือนและรายได้' (Salary & Income)
   - 'อื่นๆ' (Others)
4. Merchant / Counterparty: Name of the shop, person, receiver, or sender in Thai or English as appeared.
5. Date: in YYYY-MM-DD format. If year is Buddhist era (e.g. 2567 or 67), subtract 543 to get Gregorian year (2024).
6. Time: in HH:mm format (24h).
7. Note/Description: Brief description or details of the transaction in Thai.`,
    };

    const response = await generateContentWithRetry({
      contents: { parts: [imagePart, textPart] },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            transactionType: {
              type: Type.STRING,
              description: "Must be 'expense' or 'income'.",
            },
            amount: {
              type: Type.NUMBER,
              description: "Total amount in Thai Baht (THB).",
            },
            category: {
              type: Type.STRING,
              description: "The Thai category name.",
            },
            merchantName: {
              type: Type.STRING,
              description: "The shop, person, merchant, or organization name.",
            },
            date: {
              type: Type.STRING,
              description: "Transaction date in YYYY-MM-DD format.",
            },
            time: {
              type: Type.STRING,
              description: "Transaction time in HH:mm format (optional, default empty string).",
            },
            note: {
              type: Type.STRING,
              description: "Short descriptive note of what was purchased or transferred.",
            },
          },
          required: ["transactionType", "amount", "category", "merchantName", "date"],
        },
      },
    });

    const text = response.text;
    if (!text) {
      throw new Error("Empty response from Gemini API");
    }

    const result = JSON.parse(text.trim());
    res.json({ success: true, data: result });
  } catch (error: any) {
    console.error("Error parsing slip:", error);
    res.status(500).json({ success: false, error: error.message || "Internal Server Error" });
  }
});

// API endpoint to analyze spending and give financial advice using Gemini
app.post("/api/analyze-spending", async (req, res) => {
  try {
    const { transactions, monthName } = req.body;

    if (!transactions || !Array.isArray(transactions)) {
      return res.status(400).json({ error: "Missing transactions array" });
    }

    // Calculate basic statistics to pass to the prompt
    let totalIncome = 0;
    let totalExpense = 0;
    const categoryTotals: Record<string, number> = {};

    transactions.forEach((tx: any) => {
      const amount = Number(tx.amount) || 0;
      if (tx.type === "income") {
        totalIncome += amount;
      } else if (tx.type === "expense") {
        totalExpense += amount;
        categoryTotals[tx.category] = (categoryTotals[tx.category] || 0) + amount;
      }
    });

    const categoriesStr = Object.entries(categoryTotals)
      .map(([cat, total]) => `- ${cat}: ${total.toLocaleString()} บาท`)
      .join("\n");

    const textPart = {
      text: `Analyze this monthly financial data for the month of "${monthName}":
- Total Income (รายรับทั้งหมด): ${totalIncome.toLocaleString()} THB
- Total Expense (รายจ่ายทั้งหมด): ${totalExpense.toLocaleString()} THB
- Net Balance (ยอดเงินเหลือสุทธิ): ${(totalIncome - totalExpense).toLocaleString()} THB

Breakdown of expenses by category:
${categoriesStr || "ไม่มีข้อมูลรายจ่าย"}

Give a friendly, helpful, and highly professional financial consultation in Thai language.
Return a structured JSON with:
1. "summary": A brief, comforting, yet objective summary of their financial health this month (2-3 sentences).
2. "insights": An array of 3 bullet points, each stating a key observation, highlight, or savings opportunity. Be specific about categories (e.g., if Food or Shopping is high).
3. "suggestion": A general positive suggestion or motivational quote for saving or investing (1-2 sentences).
4. "status": A rating of their spending style: 'excellent' (saving > 30%), 'good' (saving 10-30%), 'warning' (spending > 90% of income), or 'critical' (spending more than income).`,
    };

    const response = await generateContentWithRetry({
      contents: { parts: [textPart] },
      config: {
        responseMimeType: "application/json",
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            summary: {
              type: Type.STRING,
              description: "Summary of financial status in Thai.",
            },
            insights: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
              description: "3 concrete, actionable insights in Thai.",
            },
            suggestion: {
              type: Type.STRING,
              description: "A motivational advice or financial tip in Thai.",
            },
            status: {
              type: Type.STRING,
              description: "One of: 'excellent', 'good', 'warning', 'critical'.",
            },
          },
          required: ["summary", "insights", "suggestion", "status"],
        },
      },
    });

    const text = response.text;
    if (!text) {
      throw new Error("Empty response from Gemini API");
    }

    const result = JSON.parse(text.trim());
    res.json({ success: true, data: result });
  } catch (error: any) {
    console.error("Error analyzing spending:", error);
    res.status(500).json({ success: false, error: error.message || "Internal Server Error" });
  }
});

// Storage for captured LINE IDs
interface CapturedId {
  id: string;
  type: "user" | "group";
  timestamp: string;
  message: string;
}

let capturedLineIds: CapturedId[] = [];

// Try to load initial captured ids from a file if it exists, for durability across server restarts
const CAPTURED_IDS_FILE = path.join(process.cwd(), "captured_line_ids.json");
const LINE_CONFIG_FILE = path.join(process.cwd(), "line_config.json");

try {
  if (fs.existsSync(CAPTURED_IDS_FILE)) {
    capturedLineIds = JSON.parse(fs.readFileSync(CAPTURED_IDS_FILE, "utf-8"));
  }
} catch (e) {
  console.error("Error reading captured_line_ids.json", e);
}

function saveCapturedIds() {
  try {
    fs.writeFileSync(CAPTURED_IDS_FILE, JSON.stringify(capturedLineIds, null, 2), "utf-8");
  } catch (e) {
    console.error("Error saving captured_line_ids.json", e);
  }
}

function saveLineConfigOnServer(token: string) {
  try {
    fs.writeFileSync(LINE_CONFIG_FILE, JSON.stringify({ channelAccessToken: token }), "utf-8");
  } catch (err) {
    console.error("Error saving line config on server:", err);
  }
}

function getLineConfigOnServer(): string {
  try {
    if (fs.existsSync(LINE_CONFIG_FILE)) {
      const data = JSON.parse(fs.readFileSync(LINE_CONFIG_FILE, "utf-8"));
      return data.channelAccessToken || "";
    }
  } catch (err) {
    console.error("Error reading line config from server:", err);
  }
  return "";
}

// LINE Webhook Endpoint to capture User ID and Group ID when they send "ข้อรับการแจ้งเตือน"
app.post("/api/line-webhook", async (req, res) => {
  try {
    console.log("[LINE Webhook] Received webhook payload:", JSON.stringify(req.body));
    const { events } = req.body;
    if (!events || !Array.isArray(events)) {
      console.log("[LINE Webhook] No events array found in payload");
      return res.status(200).send("OK");
    }

    const token = getLineConfigOnServer() || process.env.LINE_CHANNEL_ACCESS_TOKEN || "";

    for (const event of events) {
      if (event.type === "message" && event.message && event.message.type === "text") {
        const text = event.message.text.trim();
        const source = event.source;
        if (!source) continue;

        let targetId = "";
        let type: "user" | "group" = "user";

        if (source.type === "user") {
          targetId = source.userId;
          type = "user";
        } else if (source.type === "group") {
          targetId = source.groupId;
          type = "group";
        } else if (source.type === "room") {
          targetId = source.roomId;
          type = "group";
        }

        if (!targetId) continue;

        // If the user sends "ขอรับการแจ้งเตือน" or other variations
        const isTrigger = text === "ข้อรับการแจ้งเตือน" || text.includes("ข้อรับการแจ้งเตือน") ||
                          text === "ขอรับการแจ้งเตือน" || text.includes("ขอรับการแจ้งเตือน") ||
                          text.includes("ขอรับแจ้งเตือน") || text.includes("ข้อรับแจ้งเตือน") ||
                          text.includes("รับการแจ้งเตือน") || text.includes("รับแจ้งเตือน");

        if (isTrigger) {
          // Add or update the list of captured IDs
          const existingIndex = capturedLineIds.findIndex(item => item.id === targetId);
          const newEntry: CapturedId = {
            id: targetId,
            type: type,
            timestamp: new Date().toISOString(),
            message: text
          };

          if (existingIndex !== -1) {
            capturedLineIds[existingIndex] = newEntry;
          } else {
            capturedLineIds.unshift(newEntry);
          }

          if (capturedLineIds.length > 50) {
            capturedLineIds = capturedLineIds.slice(0, 50);
          }
          saveCapturedIds();

          // Send a friendly reply back to user/group on LINE if token is configured
          if (token && event.replyToken) {
            try {
              const replyUrl = "https://api.line.me/v2/bot/message/reply";
              await safeHttpPost(
                replyUrl,
                {
                  "Authorization": `Bearer ${token}`
                },
                {
                  replyToken: event.replyToken,
                  messages: [
                    {
                      type: "text",
                      text: `🤖 ระบบบันทึกรหัสของคุณเรียบร้อยแล้ว!\n\nรหัสรับแจ้งเตือนของคุณคือ:\n👉 ${targetId}\n\nคัดลอกรหัสนี้ไปกรอกในหน้าตั้งค่าแอปพลิเคชัน เพื่อเปิดใช้งานระบบสรุปค่าใช้จ่ายประจำวันได้ทันทีค่ะ! 🌸`
                    }
                  ]
                }
              );
              console.log(`Successfully replied to LINE targetId: ${targetId}`);
            } catch (replyErr) {
              console.error("Error replying to LINE user via replyToken:", replyErr);
            }
          }
        }
      }
    }

    res.status(200).send("OK");
  } catch (error: any) {
    console.error("Error in line-webhook:", error);
    res.status(200).send("OK"); // Avoid retrying on errors
  }
});

// Helper to convert plain-text financial summary into a beautiful LINE Flex Message card
function tryConvertTextToFlexMessage(text: string): any | null {
  if (!text) return null;
  try {
    const isDaily = text.includes("สรุปประจำวัน");
    const isMonthly = text.includes("สรุปประจำเดือน");

    if (!isDaily && !isMonthly) {
      return null; // Not a summary report, fallback to regular text
    }

    // Parse Date
    let dateVal = "";
    const dateMatch = text.match(/(?:ประจำวันที่|วันที่สรุป|ประจำเดือน)[^\n:]*:[ \t]*([^\n]+)/i);
    if (dateMatch) {
      dateVal = dateMatch[1].trim();
    } else {
      dateVal = new Date().toLocaleDateString("th-TH");
    }

    // Parse Income
    let incomeVal = "0.00";
    const incomeMatch = text.match(/(?:รายรับรวม|รายรับ)[^\n:]*:[ \t]*฿?[ \t]*([\d,.]+)/i);
    if (incomeMatch) {
      incomeVal = incomeMatch[1].trim();
    }

    // Parse Expense
    let expenseVal = "0.00";
    const expenseMatch = text.match(/(?:รายจ่ายรวม|รายจ่าย)[^\n:]*:[ \t]*฿?[ \t]*([\d,.]+)/i);
    if (expenseMatch) {
      expenseVal = expenseMatch[1].trim();
    }

    // Parse Net
    let netVal = "0.00";
    const netMatch = text.match(/(?:ยอดเงินคงเหลือ|ยอดคงเหลือ)[^\n:]*:[ \t]*฿?[ \t]*(-?[\d,.]+)/i);
    if (netMatch) {
      netVal = netMatch[1].trim();
    }

    // Parse Categories
    const categories: { name: string; amount: string }[] = [];
    const catRegex = /•\s*([^:\n]+)\s*:\s*฿?\s*([\d,.]+)/g;
    let catMatch;
    while ((catMatch = catRegex.exec(text)) !== null) {
      categories.push({
        name: catMatch[1].trim(),
        amount: catMatch[2].trim()
      });
    }

    // Fallback Expense calculation if expenseVal parsed as 0.00 but categories exist
    if ((!expenseVal || expenseVal === "0.00") && categories.length > 0) {
      const sumCat = categories.reduce((s, c) => s + (parseFloat(c.amount.replace(/,/g, "")) || 0), 0);
      if (sumCat > 0) {
        expenseVal = sumCat.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
      }
    }

    // Parse AI Analysis
    let aiAnalysis = "";
    const aiMarker = text.indexOf("💡");
    if (aiMarker !== -1) {
      const aiPart = text.substring(aiMarker);
      const lines = aiPart.split("\n");
      const filteredLines = lines.slice(1).filter(l => l.trim().length > 0 && !l.toLowerCase().includes("วิเคราะห์"));
      aiAnalysis = filteredLines.join("\n").trim();
      if (!aiAnalysis) {
        aiAnalysis = lines.slice(1).join("\n").trim();
      }
    }

    // Parse Transactions List
    const transactionsList: string[] = [];
    let transactionsTitle = "";
    const listHeaderMatch = text.match(/(รายการทั้งหมดใน[^\n:]+):?/);
    if (listHeaderMatch) {
      transactionsTitle = listHeaderMatch[1].trim();
      const startIndex = text.indexOf(listHeaderMatch[0]);
      if (startIndex !== -1) {
        let remainingText = text.substring(startIndex + listHeaderMatch[0].length);
        const aiIndex = remainingText.indexOf("💡");
        if (aiIndex !== -1) {
          remainingText = remainingText.substring(0, aiIndex);
        }
        const rawLines = remainingText.split("\n");
        for (const line of rawLines) {
          const trimmed = line.trim();
          if (trimmed) {
            transactionsList.push(trimmed);
          }
        }
      }
    }

    // Build the gorgeous visual bubble
    const flexBubble: any = {
      type: "bubble",
      size: "giga",
      styles: {
        body: {
          backgroundColor: "#ffffff"
        }
      },
      body: {
        type: "box",
        layout: "vertical",
        paddingAll: "24px",
        spacing: "md",
        contents: [
          // Header with Icon
          {
            type: "box",
            layout: "horizontal",
            alignItems: "center",
            contents: [
              {
                type: "text",
                text: isDaily ? "📋" : "📊",
                size: "xxl",
                flex: 0,
                align: "start"
              },
              {
                type: "text",
                text: isDaily ? "รายงานสรุปการเงินรายวัน" : "รายงานสรุปการเงินประจำเดือน",
                weight: "bold",
                size: "xl",
                color: "#1e293b",
                margin: "lg",
                flex: 1
              }
            ]
          },
          // Divider
          {
            type: "separator",
            margin: "md",
            color: "#e2e8f0"
          },
          // Content Rows (Replicating the visual layout requested by the user!)
          {
            type: "box",
            layout: "vertical",
            margin: "lg",
            spacing: "lg",
            contents: [
              // Row 1: Date
              {
                type: "box",
                layout: "horizontal",
                alignItems: "center",
                contents: [
                  {
                    type: "text",
                    text: "📅",
                    flex: 0,
                    size: "md"
                  },
                  {
                    type: "text",
                    text: isDaily ? "วันที่สรุป" : "ประจำเดือน",
                    color: "#64748b",
                    size: "sm",
                    margin: "md",
                    flex: 4
                  },
                  {
                    type: "text",
                    text: `: ${dateVal}`,
                    weight: "bold",
                    size: "sm",
                    color: "#0f172a",
                    flex: 6,
                    align: "start"
                  }
                ]
              },
              // Row 2: Income
              {
                type: "box",
                layout: "horizontal",
                alignItems: "center",
                contents: [
                  {
                    type: "text",
                    text: "🟢",
                    flex: 0,
                    size: "md"
                  },
                  {
                    type: "text",
                    text: "รายรับรวม",
                    color: "#64748b",
                    size: "sm",
                    margin: "md",
                    flex: 4
                  },
                  {
                    type: "text",
                    text: `: ฿${incomeVal}`,
                    weight: "bold",
                    size: "sm",
                    color: "#10b981",
                    flex: 6,
                    align: "start"
                  }
                ]
              },
              // Row 3: Expense
              {
                type: "box",
                layout: "horizontal",
                alignItems: "center",
                contents: [
                  {
                    type: "text",
                    text: "🔴",
                    flex: 0,
                    size: "md"
                  },
                  {
                    type: "text",
                    text: "รายจ่ายรวม",
                    color: "#64748b",
                    size: "sm",
                    margin: "md",
                    flex: 4
                  },
                  {
                    type: "text",
                    text: `: ฿${expenseVal}`,
                    weight: "bold",
                    size: "sm",
                    color: "#ef4444",
                    flex: 6,
                    align: "start"
                  }
                ]
              },
              // Row 4: Net Balance
              {
                type: "box",
                layout: "horizontal",
                alignItems: "center",
                contents: [
                  {
                    type: "text",
                    text: "⚖️",
                    flex: 0,
                    size: "md"
                  },
                  {
                    type: "text",
                    text: "ยอดคงเหลือ",
                    color: "#64748b",
                    size: "sm",
                    margin: "md",
                    flex: 4
                  },
                  {
                    type: "text",
                    text: `: ฿${netVal}`,
                    weight: "bold",
                    size: "sm",
                    color: netVal.startsWith("-") ? "#ef4444" : "#2563eb",
                    flex: 6,
                    align: "start"
                  }
                ]
              }
            ]
          }
        ]
      }
    };

    // Add Category Breakdown
    if (categories.length > 0) {
      flexBubble.body.contents.push(
        {
          type: "separator",
          margin: "lg",
          color: "#e2e8f0"
        },
        {
          type: "box",
          layout: "vertical",
          margin: "md",
          spacing: "sm",
          contents: [
            {
              type: "box",
              layout: "horizontal",
              contents: [
                {
                  type: "text",
                  text: "📦",
                  flex: 0,
                  size: "sm"
                },
                {
                  type: "text",
                  text: "แยกตามหมวดหมู่รายจ่าย",
                  weight: "bold",
                  size: "sm",
                  color: "#475569",
                  margin: "md"
                }
              ]
            },
            ...categories.map(cat => ({
              type: "box",
              layout: "horizontal",
              margin: "xs",
              contents: [
                {
                  type: "text",
                  text: `  • ${cat.name}`,
                  color: "#64748b",
                  size: "xs",
                  flex: 5
                },
                {
                  type: "text",
                  text: `: ฿${cat.amount}`,
                  weight: "bold",
                  size: "xs",
                  color: "#334155",
                  flex: 5,
                  align: "start"
                }
              ]
            }))
          ]
        }
      );
    }

    // Add Transactions List
    if (transactionsList.length > 0) {
      flexBubble.body.contents.push(
        {
          type: "separator",
          margin: "lg",
          color: "#e2e8f0"
        },
        {
          type: "box",
          layout: "vertical",
          margin: "md",
          spacing: "xs",
          contents: [
            {
              type: "box",
              layout: "horizontal",
              margin: "none",
              contents: [
                {
                  type: "text",
                  text: "📝",
                  flex: 0,
                  size: "sm"
                },
                {
                  type: "text",
                  text: transactionsTitle || "รายการธุรกรรมทั้งหมด",
                  weight: "bold",
                  size: "sm",
                  color: "#475569",
                  margin: "md"
                }
              ]
            },
            ...transactionsList.map(item => ({
              type: "text",
              text: item,
              wrap: true,
              size: "xs",
              color: "#334155",
              margin: "xs"
            }))
          ]
        }
      );
    }

    // Add AI Analysis
    if (aiAnalysis) {
      flexBubble.body.contents.push(
        {
          type: "separator",
          margin: "lg",
          color: "#e2e8f0"
        },
        {
          type: "box",
          layout: "vertical",
          margin: "md",
          paddingAll: "14px",
          backgroundColor: "#f8fafc",
          cornerRadius: "md",
          contents: [
            {
              type: "box",
              layout: "horizontal",
              contents: [
                {
                  type: "text",
                  text: "💡",
                  flex: 0,
                  size: "sm"
                },
                {
                  type: "text",
                  text: "บทวิเคราะห์อัจฉริยะ (AI)",
                  weight: "bold",
                  size: "xs",
                  color: "#3b82f6",
                  margin: "md"
                }
              ]
            },
            {
              type: "text",
              text: aiAnalysis,
              wrap: true,
              size: "xs",
              color: "#475569",
              margin: "sm"
            }
          ]
        }
      );
    }

    return {
      type: "flex",
      altText: isDaily ? "รายงานสรุปการเงินประจำวัน 📋" : "รายงานสรุปการเงินประจำเดือน 📊",
      contents: flexBubble
    };
  } catch (err) {
    console.error("Error converting text to LINE Flex Message:", err);
    return null;
  }
}

// Endpoint to retrieve captured LINE IDs
app.get("/api/line-captured-ids", (req, res) => {
  res.json({ success: true, data: capturedLineIds });
});

// API endpoint to send message via LINE Messaging API (LINE Bot) - The modern replacement of LINE Notify
app.post("/api/send-line-message", async (req, res) => {
  try {
    const { channelAccessToken, targetId, message, sendType } = req.body;

    if (!channelAccessToken || !message) {
      return res.status(400).json({ success: false, error: "Missing Channel Access Token or message" });
    }

    // Automatically cache/save token on server for the webhook replies
    saveLineConfigOnServer(channelAccessToken);

    const isPush = sendType ? (sendType === "push") : !!(targetId && targetId.trim());
    const url = isPush 
      ? "https://api.line.me/v2/bot/message/push" 
      : "https://api.line.me/v2/bot/message/broadcast";

    const messagesArray: any[] = [];
    const flexMsg = tryConvertTextToFlexMessage(message);
    if (flexMsg) {
      messagesArray.push(flexMsg);
    } else {
      // Send plain text only if we couldn't parse/convert to a Flex Message
      messagesArray.push({
        type: "text",
        text: message,
      });
    }

    const body: any = {
      messages: messagesArray
    };

    if (isPush) {
      body.to = targetId.trim();
    }

    const response = await safeHttpPost(
      url,
      {
        "Authorization": `Bearer ${channelAccessToken}`
      },
      body
    );

    let resData: any = response.json() || { message: response.text };

    if (response.ok) {
      res.json({ success: true, data: resData });
    } else {
      res.status(response.status).json({ 
        success: false, 
        error: resData.message || `Failed to send LINE message (Status: ${response.status})`,
        details: resData.details || []
      });
    }
  } catch (error: any) {
    console.error("Error sending LINE message:", error);
    res.status(500).json({ success: false, error: error.message || "Internal Server Error" });
  }
});

// Helper to get Bangkok time parts (ICT, UTC+7) completely timezone-independent
interface BangkokParts {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  dateStr: string; // YYYY-MM-DD
}

function getBangkokParts(date: Date = new Date()): BangkokParts {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Bangkok",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false
  });
  const parts = formatter.formatToParts(date);
  const partMap: Record<string, string> = {};
  for (const part of parts) {
    partMap[part.type] = part.value;
  }
  return {
    year: parseInt(partMap.year, 10),
    month: parseInt(partMap.month, 10),
    day: parseInt(partMap.day, 10),
    hour: parseInt(partMap.hour, 10),
    minute: parseInt(partMap.minute, 10),
    second: parseInt(partMap.second, 10),
    dateStr: `${partMap.year}-${partMap.month}-${partMap.day}`
  };
}

// Helper to get Bangkok time (ICT, UTC+7)
function getBangkokTime(): Date {
  const now = new Date();
  return new Date(now.getTime() + (3600000 * 7));
}

// Helper to format Thai date
function formatThaiDate(dateStr: string) {
  if (!dateStr) return "";
  const [year, month, day] = dateStr.split("-");
  const months = [
    "ม.ค.", "ก.พ.", "มี.ค.", "เม.ย.", "พ.ค.", "มิ.ย.",
    "ก.ค.", "ส.ค.", "ก.ย.", "ต.ค.", "พ.ย.", "ธ.ค."
  ];
  const mIdx = parseInt(month, 10) - 1;
  const yVal = parseInt(year, 10);
  const thaiYear = isNaN(yVal) ? "" : `${yVal + 543}`;
  return `${parseInt(day, 10)} ${months[mIdx] || ""} ${thaiYear}`;
}

// Helper to format Thai Month
function formatThaiMonth(yearMonthStr: string) {
  const [year, month] = yearMonthStr.split("-");
  const fullMonths = [
    "มกราคม", "กุมภาพันธ์", "มีนาคม", "เมษายน", "พฤษภาคม", "มิถุนายน",
    "กรกฎาคม", "สิงหาคม", "กันยายน", "ตุลาคม", "พฤศจิกายน", "ธันวาคม"
  ];
  const mIdx = parseInt(month, 10) - 1;
  const yVal = parseInt(year, 10);
  const thaiYear = isNaN(yVal) ? "" : `${yVal + 543}`;
  return `${fullMonths[mIdx] || ""} ${thaiYear}`;
}

// Main background summary task runner
async function runLineSummaryTask(bkkDate: Date, forceRunMonthly: boolean = false) {
  const todayParts = getBangkokParts(bkkDate);
  console.log(`[Scheduler] Starting LINE summary task for Bangkok date: ${todayParts.dateStr}`);
  
  const CONFIG_PATH = path.join(process.cwd(), "firebase-applet-config.json");
  let firebaseConfig: any = {};
  if (fs.existsSync(CONFIG_PATH)) {
    try {
      firebaseConfig = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf-8"));
    } catch (err) {
      console.error("Error reading firebase-applet-config.json:", err);
    }
  }

  if (!firebaseConfig.apiKey) {
    console.warn("No firebase config found, cannot run LINE summary background task.");
    return { success: false, reason: "No firebase config found" };
  }

  const apps = getApps();
  let fApp;
  if (apps.length > 0) {
    fApp = apps[0];
  } else {
    fApp = initializeApp(firebaseConfig);
  }

  const db = firebaseConfig.firestoreDatabaseId
    ? getFirestore(fApp, firebaseConfig.firestoreDatabaseId)
    : getFirestore(fApp);

  const usersSnapshot = await getDocs(collection(db, "users"));
  const summaryResults: any[] = [];

  // Yesterday calculation (subtract 24 hours of milliseconds timezone-safely)
  const yesterdayDate = new Date(bkkDate.getTime() - 24 * 60 * 60 * 1000);
  const yesterdayParts = getBangkokParts(yesterdayDate);
  const yesterdayStr = yesterdayParts.dateStr;

  // Monthly check (Is today the 1st day of the month in Bangkok timezone?)
  const isFirstDayOfMonth = todayParts.day === 1 || forceRunMonthly;
  const prevMonthStr = `${yesterdayParts.year}-${String(yesterdayParts.month).padStart(2, "0")}`;

  for (const userDoc of usersSnapshot.docs) {
    const userData = userDoc.data();
    const userId = userDoc.id;

    // Get LINE configuration
    const token = userData.lineChannelAccessToken || getLineConfigOnServer() || process.env.LINE_CHANNEL_ACCESS_TOKEN || "";
    const targetId = userData.lineUserId || (capturedLineIds[0]?.id) || "";
    const sendType = userData.lineSendType || "broadcast";

    if (!token) {
      console.log(`[Scheduler] Skipping user "${userId}" - No LINE token configured.`);
      continue;
    }

    console.log(`[Scheduler] Processing summary for user "${userId}" with target LINE: ${targetId || "broadcast"}`);

    try {
      // 1. Fetch transactions
      const txSnapshot = await getDocs(collection(db, "users", userId, "transactions"));
      const transactions: any[] = [];
      txSnapshot.forEach(doc => transactions.push(doc.data()));

      // 2. Fetch wallets
      const wSnapshot = await getDocs(collection(db, "users", userId, "wallets"));
      const wallets: any[] = [];
      wSnapshot.forEach(doc => wallets.push(doc.data()));

      // 3. Filter for yesterday's transactions
      const yesterdayTransactions = transactions.filter(tx => tx.date === yesterdayStr);

      // Calculations
      const incomes = yesterdayTransactions.filter(tx => tx.type === "income");
      const expenses = yesterdayTransactions.filter(tx => tx.type === "expense");
      const totalIncome = incomes.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
      const totalExpense = expenses.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
      const netAmount = totalIncome - totalExpense;

      const expenseByCategory: Record<string, number> = {};
      expenses.forEach((tx) => {
        expenseByCategory[tx.category] = (expenseByCategory[tx.category] || 0) + (Number(tx.amount) || 0);
      });

      // Prepare Daily message
      const dateStr = formatThaiDate(yesterdayStr);
      let dailyMessage = `[FinanceAI สรุปประจำวัน]
🗓 ประจำวันที่: ${dateStr}

📊 ภาพรวมเมื่อวาน:
🟢 รายรับรวม: ฿${totalIncome.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
🔴 รายจ่ายรวม: ฿${totalExpense.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
⚖️ ยอดคงเหลือสุทธิ: ฿${netAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}

`;

      if (expenses.length > 0) {
        dailyMessage += `แยกตามหมวดหมู่รายจ่าย:\n`;
        Object.entries(expenseByCategory).forEach(([cat, amt]) => {
          dailyMessage += `• ${cat}: ฿${amt.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\n`;
        });
        dailyMessage += `\n`;
      }

      if (yesterdayTransactions.length > 0) {
        dailyMessage += `รายการทั้งหมดเมื่อวาน (${yesterdayTransactions.length} รายการ):\n`;
        yesterdayTransactions.forEach((tx, idx) => {
          const typeSign = tx.type === "income" ? "🟢 [รับ]" : tx.type === "expense" ? "🔴 [จ่าย]" : "🔵 [โอน]";
          const walletName = wallets.find((w) => w.id === tx.walletId)?.name || "ทั่วไป";
          const toWalletName = tx.type === "transfer" && tx.toWalletId 
            ? ` -> ${wallets.find((w) => w.id === tx.toWalletId)?.name || "ทั่วไป"}` 
            : "";
          const details = tx.merchantName ? ` (${tx.merchantName})` : "";
          const note = tx.note ? ` - โน้ต: ${tx.note}` : "";
          const isAI = Boolean(tx.createdByAI || tx.sourceType === "ai" || tx.recordedByRole === "ai" || tx.sourceAiName);
          const actorName = isAI ? (tx.sourceAiName || tx.recordedByName || "AI") : (tx.recordedByName || "ผู้ใช้");
          const actorTag = isAI ? ` [🤖 โดย AI: ${actorName}]` : ` [👤 โดยผู้ใช้: ${actorName}]`;
          dailyMessage += `${idx + 1}) ${typeSign} ฿${(Number(tx.amount) || 0).toLocaleString()} | ${tx.category}${details} [ผ่าน ${walletName}${toWalletName}]${note}${actorTag}\n`;
        });
      } else {
        dailyMessage += `⚠️ ไม่มีรายการบันทึกรายรับ-รายจ่ายเมื่อวาน`;
      }

      // Daily AI analysis
      let aiDailyAnalysis = "";
      if (yesterdayTransactions.length > 0) {
        try {
          const categoriesStr = Object.entries(expenseByCategory)
            .map(([cat, total]) => `- ${cat}: ${total.toLocaleString()} บาท`)
            .join("\n");
          
          const prompt = `คุณคือผู้ช่วยวางแผนการเงินอัจฉริยะ (FinanceAI) วิเคราะห์ข้อมูลรายวันของวันที่ ${dateStr} สำหรับผู้ใช้ ${userId}:
- รายรับรวม: ${totalIncome} บาท
- รายจ่ายรวม: ${totalExpense} บาท
- ยอดคงเหลือสุทธิ: ${netAmount} บาท
รายจ่ายแยกหมวดหมู่:
${categoriesStr || "ไม่มีรายจ่าย"}

ช่วยสรุปและให้ข้อคิดหรือเคล็ดลับสั้นๆ ในการใช้จ่ายและการออมเงิน (ขอภาษาไทยที่กระชับ อบอุ่น เป็นกันเอง ความยาวประมาณ 2-3 ประโยค ไม่ต้องมีหัวข้อเยอะ)`;

          const aiResponse = await generateContentWithRetry({
            contents: { parts: [{ text: prompt }] },
            config: {}
          });

          if (aiResponse && aiResponse.text) {
            aiDailyAnalysis = aiResponse.text.trim();
          }
        } catch (aiErr: any) {
          console.error("AI Daily Analysis failed:", aiErr);
          aiDailyAnalysis = "พยายามรักษาวินัยการออมอย่างต่อเนื่อง เพื่อสุขภาพทางการเงินที่แข็งแรงในอนาคตค่ะ! 🌸";
        }
      } else {
        aiDailyAnalysis = "เมื่อวานไม่มีการเคลื่อนไหวทางการเงิน อย่าลืมบันทึกรายการอย่างสม่ำเสมอเพื่อการวิเคราะห์ที่แม่นยำนะคะ!";
      }

      if (aiDailyAnalysis) {
        dailyMessage += `\n💡 บทวิเคราะห์โดย AI:\n${aiDailyAnalysis}`;
      }

      // Send daily summary to LINE
      console.log(`[Scheduler] Sending Daily Summary to LINE for user: ${userId}`);
      await sendLineBotMessage(token, targetId, dailyMessage, sendType);

      let monthlySent = false;
      // 4. Monthly Summary (Only on the 1st day of the month)
      if (isFirstDayOfMonth) {
        console.log(`[Scheduler] First day of month detected. Compiling Monthly Summary for user: ${userId}`);
        const monthlyTransactions = transactions.filter(tx => tx.date.startsWith(prevMonthStr));

        const mIncomes = monthlyTransactions.filter(tx => tx.type === "income");
        const mExpenses = monthlyTransactions.filter(tx => tx.type === "expense");
        const mTotalIncome = mIncomes.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
        const mTotalExpense = mExpenses.reduce((sum, tx) => sum + (Number(tx.amount) || 0), 0);
        const mNetAmount = mTotalIncome - mTotalExpense;

        const mExpenseByCategory: Record<string, number> = {};
        mExpenses.forEach((tx) => {
          mExpenseByCategory[tx.category] = (mExpenseByCategory[tx.category] || 0) + (Number(tx.amount) || 0);
        });

        const monthStr = formatThaiMonth(prevMonthStr);
        let monthlyMessage = `[FinanceAI สรุปประจำเดือน]
🗓 ประจำเดือน: ${monthStr}

📊 ภาพรวมรายเดือน:
🟢 รายรับทั้งหมด: ฿${mTotalIncome.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
🔴 รายจ่ายทั้งหมด: ฿${mTotalExpense.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
⚖️ ยอดคงเหลือสุทธิ: ฿${mNetAmount.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}

แยกตามหมวดหมู่รายจ่ายทั้งเดือน:
`;

        if (mExpenses.length > 0) {
          Object.entries(mExpenseByCategory).forEach(([cat, amt]) => {
            monthlyMessage += `• ${cat}: ฿${amt.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}\n`;
          });
        } else {
          monthlyMessage += `⚠️ ไม่มีข้อมูลรายจ่ายรายเดือน\n`;
        }

        let aiMonthlyAnalysis = "";
        try {
          const mCategoriesStr = Object.entries(mExpenseByCategory)
            .map(([cat, total]) => `- ${cat}: ${total.toLocaleString()} บาท`)
            .join("\n");
          
          const mPrompt = `คุณคือผู้เชี่ยวชาญด้านการวางแผนการเงินระดับสูง (FinanceAI) วิเคราะห์สุขภาพทางการเงินและพฤติกรรมการใช้จ่ายรายเดือนของเดือน ${monthStr} สำหรับผู้ใช้ ${userId}:
- รายรับทั้งหมด: ${mTotalIncome} บาท
- รายจ่ายทั้งหมด: ${mTotalExpense} บาท
- ยอดคงเหลือสุทธิ: ${mNetAmount} บาท
รายจ่ายแยกตามหมวดหมู่:
${mCategoriesStr || "ไม่มีข้อมูลรายจ่าย"}

โปรดให้บทวิเคราะห์ที่ละเอียด ครอบคลุม ชื่นชมจุดที่ดี และแนะนำจุดที่สามารถประหยัดหรือพัฒนาได้ในเดือนถัดไป (ขอภาษาไทยที่น่าเชื่อถือ เป็นกันเอง ให้กำลังใจ ความยาวประมาณ 3-4 ประโยค)`;

          const aiResponse = await generateContentWithRetry({
            contents: { parts: [{ text: mPrompt }] },
            config: {}
          });

          if (aiResponse && aiResponse.text) {
            aiMonthlyAnalysis = aiResponse.text.trim();
          }
        } catch (aiErr: any) {
          console.error("AI Monthly Analysis failed:", aiErr);
          aiMonthlyAnalysis = "การออมในระยะยาวต้องการความสม่ำเสมอ พยายามตั้งเป้าหมายการใช้จ่ายและควบคุมหมวดหมู่ฟุ่มเฟือยเพื่อเพิ่มยอดเงินคงเหลือในแต่ละเดือนนะคะ! 🌸";
        }

        if (aiMonthlyAnalysis) {
          monthlyMessage += `\n💡 บทวิเคราะห์และการประเมินรายเดือนโดย AI:\n${aiMonthlyAnalysis}`;
        }

        console.log(`[Scheduler] Sending Monthly Summary to LINE for user: ${userId}`);
        await sendLineBotMessage(token, targetId, monthlyMessage, sendType);
        monthlySent = true;
      }

      summaryResults.push({ userId, status: "success", yesterdayCount: yesterdayTransactions.length, monthlySent });
    } catch (userErr: any) {
      console.error(`[Scheduler] Error running summary task for user "${userId}":`, userErr);
      summaryResults.push({ userId, status: "failed", error: userErr.message });
    }
  }

  return { success: true, results: summaryResults };
}

// Low-level helper to send LINE message
async function sendLineBotMessage(token: string, targetId: string, message: string, sendType: "push" | "broadcast") {
  const isPush = sendType === "push";
  const url = isPush 
    ? "https://api.line.me/v2/bot/message/push" 
    : "https://api.line.me/v2/bot/message/broadcast";

  const messagesArray: any[] = [];
  const flexMsg = tryConvertTextToFlexMessage(message);
  if (flexMsg) {
    messagesArray.push(flexMsg);
  } else {
    // Send plain text only if we couldn't parse/convert to a Flex Message
    messagesArray.push({
      type: "text",
      text: message,
    });
  }

  const body: any = {
    messages: messagesArray
  };

  if (isPush) {
    body.to = targetId.trim();
  }

  const response = await safeHttpPost(
    url,
    {
      "Authorization": `Bearer ${token}`
    },
    body
  );

  if (!response.ok) {
    throw new Error(`LINE message sending failed with status ${response.status}: ${response.text}`);
  }
}

// API endpoint to trigger summary manual send (for test/grading)
app.post("/api/trigger-daily-summary", async (req, res) => {
  try {
    const now = new Date();
    const forceMonthly = req.query.forceMonthly === "true";
    const results = await runLineSummaryTask(now, forceMonthly);
    const parts = getBangkokParts(now);
    res.json({ 
      success: true, 
      message: "Manual trigger completed", 
      bkkDate: `${parts.dateStr}T${String(parts.hour).padStart(2, "0")}:${String(parts.minute).padStart(2, "0")}:${String(parts.second).padStart(2, "0")}`, 
      results 
    });
  } catch (error: any) {
    console.error("Manual trigger failed:", error);
    res.status(500).json({ success: false, error: error.message || "Manual trigger failed" });
  }
});

// ============================================================================
// External AI Token System — Scoped Background Read/Write API (/api/external/*)
// ============================================================================

interface ExternalAIContext {
  userDocId: string;
  tokenId: string;
  tokenName: string;
  permissions: string[];
  expiresAt?: string;
}

type AuthenticatedRequest = express.Request & { aiContext?: ExternalAIContext };

let cachedServerDb: ReturnType<typeof getFirestore> | null = null;

function loadServerFirebaseConfig(): any {
  const candidates = [
    path.join(process.cwd(), "firebase-applet-config.json"),
    path.resolve(process.cwd(), "..", "firebase-applet-config.json"),
  ];
  try {
    const thisDir = path.dirname(fileURLToPath(import.meta.url));
    candidates.push(path.join(thisDir, "firebase-applet-config.json"));
    candidates.push(path.resolve(thisDir, "..", "firebase-applet-config.json"));
  } catch {
    // Fallback to cwd paths only
  }
  for (const configPath of candidates) {
    try {
      if (fs.existsSync(configPath)) {
        const parsed = JSON.parse(fs.readFileSync(configPath, "utf-8"));
        if (parsed && parsed.apiKey) return parsed;
      }
    } catch {
      // Try next candidate path
    }
  }
  if (process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY) {
    return {
      apiKey: process.env.FIREBASE_API_KEY || process.env.VITE_FIREBASE_API_KEY,
      authDomain: process.env.FIREBASE_AUTH_DOMAIN || process.env.VITE_FIREBASE_AUTH_DOMAIN,
      projectId: process.env.FIREBASE_PROJECT_ID || process.env.VITE_FIREBASE_PROJECT_ID,
      storageBucket: process.env.FIREBASE_STORAGE_BUCKET || process.env.VITE_FIREBASE_STORAGE_BUCKET,
      messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || process.env.VITE_FIREBASE_MESSAGING_SENDER_ID,
      appId: process.env.FIREBASE_APP_ID || process.env.VITE_FIREBASE_APP_ID,
      firestoreDatabaseId: process.env.FIREBASE_DATABASE_ID || process.env.VITE_FIREBASE_DATABASE_ID,
    };
  }
  return {};
}

function getServerDb() {
  if (cachedServerDb) return cachedServerDb;
  const firebaseConfig = loadServerFirebaseConfig();
  if (!firebaseConfig.apiKey) {
    throw new Error("Firebase configuration not found on server");
  }
  const apps = getApps();
  const fApp = apps.length > 0 ? apps[0] : initializeApp(firebaseConfig);
  cachedServerDb = firebaseConfig.firestoreDatabaseId
    ? getFirestore(fApp, firebaseConfig.firestoreDatabaseId)
    : getFirestore(fApp);
  return cachedServerDb;
}

function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value, "utf8").digest("hex");
}

function safeHashEqual(a: string, b: string): boolean {
  if (typeof a !== "string" || typeof b !== "string") return false;
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function cleanObjectForServerFirestore<T>(obj: T): T {
  if (obj === null || obj === undefined) return obj;
  if (Array.isArray(obj)) {
    return obj.map((item) => cleanObjectForServerFirestore(item)) as any;
  }
  if (typeof obj === "object") {
    const cleaned: any = {};
    for (const key in obj) {
      if (Object.prototype.hasOwnProperty.call(obj, key)) {
        const val = (obj as any)[key];
        if (val !== undefined) {
          cleaned[key] = cleanObjectForServerFirestore(val);
        }
      }
    }
    return cleaned;
  }
  return obj;
}

function sanitizeString(val: unknown, maxLen: number): string {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLen);
}

function isValidDateStr(val: unknown): val is string {
  return typeof val === "string" && /^\d{4}-\d{2}-\d{2}$/.test(val);
}

function isValidMonthStr(val: unknown): val is string {
  return typeof val === "string" && /^\d{4}-\d{2}$/.test(val);
}

function isValidTimeStr(val: unknown): val is string {
  return typeof val === "string" && /^\d{2}:\d{2}$/.test(val);
}

// Header-only extraction strictly for browser sign-in (/api/auth/token-login)
function extractRawAIToken(req: express.Request): string {
  const authHeader = req.headers.authorization;
  if (typeof authHeader === "string" && authHeader.toLowerCase().startsWith("bearer ")) {
    return authHeader.slice(7).trim();
  }
  const altHeader = req.headers["x-ai-token"];
  if (typeof altHeader === "string") {
    return altHeader.trim();
  }
  return "";
}

// External AI API extraction (/api/external/* only):
// Priority: Authorization Bearer > X-AI-Token header > JSON body.token > query ?token=...
function extractExternalAIToken(req: express.Request): string {
  const headerToken = extractRawAIToken(req);
  if (headerToken) return headerToken;

  if (req.body && typeof req.body === "object" && typeof req.body.token === "string") {
    const bodyToken = req.body.token.trim();
    if (bodyToken) return bodyToken;
  }

  const queryToken = req.query?.token;
  if (typeof queryToken === "string" && queryToken.trim()) {
    return queryToken.trim();
  }
  if (Array.isArray(queryToken) && typeof queryToken[0] === "string" && queryToken[0].trim()) {
    return queryToken[0].trim();
  }

  return "";
}

async function authenticateExternalAIToken(
  req: AuthenticatedRequest,
  res: express.Response,
  next: express.NextFunction
) {
  // Prevent caching and Referer leakage (especially important when ?token=... is used)
  res.setHeader("Referrer-Policy", "no-referrer");
  res.setHeader("Cache-Control", "no-store");

  try {
    const rawToken = extractExternalAIToken(req);
    if (!rawToken || !rawToken.startsWith("fai_") || rawToken.length < 20 || rawToken.length > 200) {
      return res.status(401).json({
        success: false,
        error:
          "Missing or invalid AI access token. Provide Authorization: Bearer fai_..., X-AI-Token header, JSON body 'token', or ?token=fai_... query parameter.",
      });
    }

    const tokenHash = sha256Hex(rawToken);
    const db = getServerDb();

    const indexRef = doc(db, "ai_token_index", tokenHash);
    const indexSnap = await getDoc(indexRef);
    if (!indexSnap.exists()) {
      return res.status(401).json({
        success: false,
        error: "Invalid or revoked AI access token.",
      });
    }

    const indexData = indexSnap.data() as { userDocId?: string; tokenId?: string; isActive?: boolean };
    if (!indexData.userDocId || !indexData.tokenId || indexData.isActive === false) {
      return res.status(401).json({
        success: false,
        error: "AI access token is inactive or revoked.",
      });
    }

    const tokenRef = doc(db, "users", indexData.userDocId, "ai_tokens", indexData.tokenId);
    const tokenSnap = await getDoc(tokenRef);
    if (!tokenSnap.exists()) {
      return res.status(401).json({
        success: false,
        error: "AI access token not found.",
      });
    }

    const tokenData = tokenSnap.data() as any;
    if (!tokenData.isActive || !safeHashEqual(tokenData.tokenHash || "", tokenHash)) {
      return res.status(401).json({
        success: false,
        error: "AI access token is disabled or invalid.",
      });
    }

    const todayStr = getBangkokParts(new Date()).dateStr;
    if (tokenData.expiresAt && isValidDateStr(tokenData.expiresAt) && tokenData.expiresAt < todayStr) {
      return res.status(401).json({
        success: false,
        error: `AI access token expired on ${tokenData.expiresAt}.`,
      });
    }

    req.aiContext = {
      userDocId: indexData.userDocId,
      tokenId: indexData.tokenId,
      tokenName: sanitizeString(tokenData.name, 80) || "External AI",
      permissions: Array.isArray(tokenData.permissions)
        ? tokenData.permissions.filter((p: unknown): p is string => typeof p === "string")
        : [],
      expiresAt: tokenData.expiresAt || undefined,
    };

    // Update usage metrics asynchronously without blocking response
    updateDoc(tokenRef, {
      lastUsedAt: new Date().toISOString(),
      usageCount: increment(1),
    }).catch(() => {});

    // Automatically log successful background GET read requests (non-blocking)
    if (req.method === "GET") {
      res.on("finish", () => {
        if (res.statusCode >= 200 && res.statusCode < 300 && req.aiContext) {
          const isSandbox = req.path.startsWith("/api/external/sandbox");
          const resource = req.path.replace(/^\/api\/external\/?/, "").split("/")[0] || "info";
          logAIAudit(req.aiContext, {
            action: isSandbox ? "sandbox" : "read",
            resource,
            method: "GET",
            endpoint: req.path,
            summary: isSandbox
              ? `อ่านข้อมูลพื้นที่ทดสอบ (${req.path})`
              : `อ่านข้อมูล ${resource} (${req.path})`,
            isSandbox,
          });
        }
      });
    }

    return next();
  } catch (err: any) {
    console.error("[External AI Auth] Error:", err);
    return res.status(500).json({
      success: false,
      error: "Failed to verify AI access token.",
    });
  }
}

function requirePermission(permission: string) {
  return (req: AuthenticatedRequest, res: express.Response, next: express.NextFunction) => {
    const ctx = req.aiContext;
    if (!ctx || !ctx.permissions.includes(permission)) {
      return res.status(403).json({
        success: false,
        error: `Permission denied: this token does not have '${permission}' access.`,
        requiredPermission: permission,
      });
    }
    return next();
  };
}

function computeWalletBalances(wallets: any[], transactions: any[]): Record<string, number> {
  const balances: Record<string, number> = {};
  wallets.forEach((w) => {
    balances[w.id] = Number(w.initialBalance) || 0;
  });
  transactions.forEach((tx) => {
    const amount = Number(tx.amount) || 0;
    if (tx.type === "income" && tx.walletId && balances[tx.walletId] !== undefined) {
      balances[tx.walletId] += amount;
    } else if (tx.type === "expense" && tx.walletId && balances[tx.walletId] !== undefined) {
      balances[tx.walletId] -= amount;
    } else if (tx.type === "transfer") {
      if (tx.walletId && balances[tx.walletId] !== undefined) {
        balances[tx.walletId] -= amount;
      }
      if (tx.toWalletId && balances[tx.toWalletId] !== undefined) {
        balances[tx.toWalletId] += amount;
      }
    }
  });
  return balances;
}

const VALID_AI_TX_TYPES = new Set(["income", "expense", "transfer"]);
const VALID_DEBT_TYPES = new Set(["borrowed", "lent"]);

const SAFE_CATEGORIES = [
  "อาหารและเครื่องดื่ม",
  "ช้อปปิ้งและของใช้",
  "การเดินทางและยานพาหนะ",
  "ค่าสาธารณูปโภค",
  "ความบันเทิง",
  "สุขภาพและความงาม",
  "ที่อยู่อาศัย",
  "เงินเดือนและรายได้",
  "ชำระหนี้",
  "โอนเงินระหว่างกระเป๋า",
  "อื่นๆ",
];

const NON_SENSITIVE_ENDPOINT_CATALOG = [
  { method: "GET", path: "/api/external/me", permission: "any valid token", description: "ตรวจสอบตัวตนและสิทธิ์ของ Token" },
  { method: "GET", path: "/api/external/catalog", permission: "read_api_catalog", description: "ดูรายการ API และหมวดหมู่ทั้งหมดที่ไม่เกี่ยวกับรหัสผ่านหรือการตั้งค่า" },
  { method: "GET", path: "/api/external/summary?month=YYYY-MM", permission: "read_summary", description: "สรุปรายรับ รายจ่าย คงเหลือ และสัดส่วนหมวดหมู่" },
  { method: "GET", path: "/api/external/transactions?month=YYYY-MM&type=&category=&limit=100", permission: "read_transactions", description: "ดึงประวัติรายการธุรกรรม" },
  { method: "POST", path: "/api/external/transactions", permission: "write_transactions", description: "เพิ่มรายการรายรับ รายจ่าย หรือโอนเงิน" },
  { method: "PUT", path: "/api/external/transactions/:txId", permission: "edit_transactions", description: "แก้ไขรายการธุรกรรมเดิม" },
  { method: "DELETE", path: "/api/external/transactions/:txId", permission: "delete_transactions", description: "ลบรายการธุรกรรม (คืนยอดหนี้อัตโนมัติหากเชื่อมอยู่)" },
  { method: "GET", path: "/api/external/wallets", permission: "read_wallets", description: "ดูรายชื่อกระเป๋าเงินและยอดคงเหลือ" },
  { method: "POST", path: "/api/external/wallets", permission: "write_wallets", description: "สร้างกระเป๋าเงินหรือกระปุกออมสินใหม่" },
  { method: "PUT", path: "/api/external/wallets/:walletId", permission: "write_wallets", description: "แก้ไขข้อมูลกระเป๋าเงิน" },
  { method: "DELETE", path: "/api/external/wallets/:walletId", permission: "write_wallets", description: "ลบกระเป๋าเงิน" },
  { method: "GET", path: "/api/external/debts?status=active|paid", permission: "read_debts", description: "ดูรายการหนี้สินและประวัติชำระคืน" },
  { method: "POST", path: "/api/external/debts", permission: "write_debts", description: "สร้างสัญญาหนี้สินใหม่" },
  { method: "PUT", path: "/api/external/debts/:debtId", permission: "edit_debts", description: "แก้ไขสัญญาหนี้สิน" },
  { method: "DELETE", path: "/api/external/debts/:debtId", permission: "edit_debts", description: "ลบสัญญาหนี้สิน" },
  { method: "POST", path: "/api/external/debts/:debtId/payments", permission: "write_debts", description: "บันทึกชำระคืนหนี้แยกเงินต้น-ดอกเบี้ย" },
  { method: "PUT", path: "/api/external/debts/:debtId/payments/:paymentId", permission: "edit_debts", description: "แก้ไขประวัติชำระคืนหนี้" },
  { method: "DELETE", path: "/api/external/debts/:debtId/payments/:paymentId", permission: "edit_debts", description: "ลบประวัติชำระคืนหนี้และคืนยอดคงเหลือ" },
  { method: "GET", path: "/api/external/goals?month=YYYY-MM", permission: "read_goals", description: "ดูเป้าหมายการออมประจำเดือน" },
  { method: "POST", path: "/api/external/goals", permission: "write_goals", description: "ตั้งหรืออัปเดตเป้าหมายการออมรายเดือน" },
  { method: "PUT", path: "/api/external/goals/:goalId", permission: "write_goals", description: "แก้ไขเป้าหมายการออม" },
  { method: "DELETE", path: "/api/external/goals/:goalId", permission: "write_goals", description: "ลบเป้าหมายการออม" },
  { method: "GET", path: "/api/external/services", permission: "read_services", description: "ดูบิลค่าน้ำ/ไฟ รถ และล้างแอร์" },
  { method: "POST", path: "/api/external/services/:serviceType", permission: "write_services", description: "เพิ่มบิล/รถ/แอร์ (utility | vehicle | ac)" },
  { method: "PUT", path: "/api/external/services/:serviceType/:id", permission: "write_services", description: "แก้ไขบิล/รถ/แอร์" },
  { method: "DELETE", path: "/api/external/services/:serviceType/:id", permission: "write_services", description: "ลบบิล/รถ/แอร์" },
  { method: "GET", path: "/api/external/salary?month=YYYY-MM", permission: "read_salary", description: "ดูข้อมูลเงินเดือนและ OT" },
  { method: "POST", path: "/api/external/salary/daily-logs", permission: "write_salary", description: "บันทึกข้อมูลการทำงานรายวัน/OT" },
  { method: "POST", path: "/api/external/salary/adjustments", permission: "write_salary", description: "เพิ่มรายการปรับปรุงรายรับ/หักเงินเดือน" },
  { method: "DELETE", path: "/api/external/salary/adjustments/:monthKey/:adjId", permission: "write_salary", description: "ลบรายการปรับปรุงเงินเดือน" },
  { method: "GET", path: "/api/external/sandbox", permission: "use_sandbox", description: "ดูรายการในพื้นที่ทดสอบ (ไม่แตะข้อมูลหลัก)" },
  { method: "POST", path: "/api/external/sandbox/transactions", permission: "use_sandbox", description: "ทดลองสร้างรายการในพื้นที่ทดสอบ" },
  { method: "PUT", path: "/api/external/sandbox/transactions/:id", permission: "use_sandbox", description: "ทดลองแก้ไขรายการในพื้นที่ทดสอบ" },
  { method: "DELETE", path: "/api/external/sandbox/transactions/:id", permission: "use_sandbox", description: "ทดลองลบรายการในพื้นที่ทดสอบ" },
  { method: "DELETE", path: "/api/external/sandbox/reset", permission: "use_sandbox", description: "ล้างรายการทดสอบทั้งหมดใน Sandbox" },
];

// Compact snapshot helper for audit logs (strips large base64 images & undefined values)
function compactForAudit(obj: any): Record<string, any> | null {
  if (!obj || typeof obj !== "object") return null;
  const result: Record<string, any> = {};
  for (const [key, val] of Object.entries(obj)) {
    if (val === undefined) continue;
    if (key === "imageUrl" || key === "tokenEncrypted" || key === "tokenEncSalt" || key === "tokenEncIv" || key === "tokenEncTag" || key === "tokenHash" || key === "password" || key === "pin") {
      continue;
    }
    if (typeof val === "string" && val.length > 300) {
      result[key] = val.slice(0, 300) + "...";
    } else if (Array.isArray(val)) {
      result[key] = val.length > 30 ? `[${val.length} items]` : val;
    } else {
      result[key] = val;
    }
  }
  return result;
}

function logAIAudit(
  ctx: { userDocId: string; tokenId: string; tokenName: string },
  entry: {
    action: "read" | "create" | "update" | "delete" | "login" | "sandbox";
    resource: string;
    resourceId?: string;
    method: string;
    endpoint: string;
    summary: string;
    isSandbox?: boolean;
    beforeData?: Record<string, any> | null;
    afterData?: Record<string, any> | null;
  }
) {
  try {
    const db = getServerDb();
    const logId = `ailog-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
    const docData = cleanObjectForServerFirestore({
      id: logId,
      tokenId: ctx.tokenId,
      tokenName: ctx.tokenName,
      action: entry.action,
      resource: entry.resource,
      resourceId: entry.resourceId,
      method: entry.method,
      endpoint: entry.endpoint,
      summary: sanitizeString(entry.summary, 300),
      isSandbox: Boolean(entry.isSandbox),
      beforeData: compactForAudit(entry.beforeData),
      afterData: compactForAudit(entry.afterData),
      createdAt: new Date().toISOString(),
    });
    setDoc(doc(db, "users", ctx.userDocId, "ai_audit_logs", logId), docData).catch(() => {});
  } catch {
    // Non-blocking audit logger
  }
}

function logServerAccess(
  userDocId: string,
  entry: {
    actorName: string;
    actorRole: "user" | "ai";
    method: "pin" | "password" | "token" | "register" | "api" | "logout";
    status: "success" | "failed";
    summary: string;
    tokenId?: string;
    tokenName?: string;
    userAgent?: string;
  }
) {
  try {
    if (!userDocId) return;
    const db = getServerDb();
    const logId = `acclog-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
    const docData = cleanObjectForServerFirestore({
      id: logId,
      actorName: sanitizeString(entry.actorName, 80) || "External AI",
      actorRole: entry.actorRole === "ai" ? "ai" : "user",
      method: entry.method,
      status: entry.status === "failed" ? "failed" : "success",
      summary: sanitizeString(entry.summary, 260),
      tokenId: entry.tokenId ? sanitizeString(entry.tokenId, 128) : undefined,
      tokenName: entry.tokenName ? sanitizeString(entry.tokenName, 80) : undefined,
      userAgent: entry.userAgent ? sanitizeString(entry.userAgent, 160) : undefined,
      createdAt: new Date().toISOString(),
    });
    setDoc(doc(db, "users", userDocId, "access_logs", logId), docData).catch(() => {});
  } catch {
    // Non-blocking access logger
  }
}

// 1. Token introspection & self-check
app.get("/api/external/me", authenticateExternalAIToken, (req: AuthenticatedRequest, res) => {
  const ctx = req.aiContext!;
  res.json({
    success: true,
    data: {
      tokenName: ctx.tokenName,
      tokenId: ctx.tokenId,
      permissions: ctx.permissions,
      expiresAt: ctx.expiresAt || null,
      acceptedTokenMethods: [
        "Authorization: Bearer fai_... (recommended)",
        "X-AI-Token: fai_...",
        "JSON body: { \"token\": \"fai_...\" }",
        "URL query: ?token=fai_... (fallback when custom headers cannot be attached)",
      ],
      endpoints: NON_SENSITIVE_ENDPOINT_CATALOG.filter(
        (ep) => ep.permission === "any valid token" || ctx.permissions.includes(ep.permission)
      ),
    },
  });
});

// 1b. Non-sensitive API catalog discovery (excludes credentials, settings, PINs, token endpoints)
app.get(
  ["/api/external/catalog", "/api/external/info"],
  authenticateExternalAIToken,
  requirePermission("read_api_catalog"),
  async (req: AuthenticatedRequest, res) => {
  const ctx = req.aiContext!;
  let categoriesList = SAFE_CATEGORIES;
  try {
    const db = getServerDb();
    const catSnap = await getDocs(collection(db, "users", ctx.userDocId, "categories"));
    const customNames: { name: string; sortOrder: number }[] = [];
    catSnap.forEach((d) => {
      const data = d.data() as any;
      if (typeof data?.name === "string" && data.name.trim()) {
        customNames.push({
          name: data.name.trim(),
          sortOrder: Number.isFinite(Number(data.sortOrder)) ? Number(data.sortOrder) : 9999,
        });
      }
    });
    if (customNames.length > 0) {
      customNames.sort((a, b) => a.sortOrder - b.sortOrder);
      const unique = Array.from(new Set(customNames.map((c) => c.name)));
      if (!unique.includes("โอนเงินระหว่างกระเป๋า")) {
        unique.push("โอนเงินระหว่างกระเป๋า");
      }
      categoriesList = unique;
    }
  } catch (err) {
    console.warn("[Catalog] Failed to read custom categories, using defaults:", err);
  }
  res.json({
    success: true,
    data: {
      tokenName: ctx.tokenName,
      permissions: ctx.permissions,
      categories: categoriesList,
      sandboxEnabled: ctx.permissions.includes("use_sandbox"),
      restrictedAreas: ["settings", "password", "pin", "ai_tokens", "line_credentials"],
      acceptedTokenMethods: [
        "Authorization: Bearer fai_... (recommended)",
        "X-AI-Token: fai_...",
        "JSON body: { \"token\": \"fai_...\" }",
        "URL query: ?token=fai_... (fallback when custom headers cannot be attached)",
      ],
      endpoints: NON_SENSITIVE_ENDPOINT_CATALOG.map((ep) => ({
        ...ep,
        permitted: ep.permission === "any valid token" || ctx.permissions.includes(ep.permission),
      })),
    },
  });
});

// 2. Read monthly financial summary
app.get(
  "/api/external/summary",
  authenticateExternalAIToken,
  requirePermission("read_summary"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const db = getServerDb();
      const bkk = getBangkokParts(new Date());
      const defaultMonth = `${bkk.year}-${String(bkk.month).padStart(2, "0")}`;
      const month = isValidMonthStr(req.query.month) ? req.query.month : defaultMonth;

      const [txSnap, walletSnap] = await Promise.all([
        getDocs(collection(db, "users", ctx.userDocId, "transactions")),
        getDocs(collection(db, "users", ctx.userDocId, "wallets")),
      ]);

      const transactions: any[] = [];
      txSnap.forEach((d) => transactions.push(d.data()));
      const wallets: any[] = [];
      walletSnap.forEach((d) => wallets.push(d.data()));

      const balances = computeWalletBalances(wallets, transactions);
      const totalWalletBalance = wallets
        .filter((w) => !w.excludeFromTotal)
        .reduce((sum, w) => sum + (balances[w.id] || 0), 0);

      const monthTxs = transactions.filter((t) => typeof t.date === "string" && t.date.startsWith(month));
      let totalIncome = 0;
      let totalExpense = 0;
      const expenseByCategory: Record<string, number> = {};
      const incomeByCategory: Record<string, number> = {};

      for (const tx of monthTxs) {
        const amt = Number(tx.amount) || 0;
        if (tx.type === "income") {
          totalIncome += amt;
          incomeByCategory[tx.category] = (incomeByCategory[tx.category] || 0) + amt;
        } else if (tx.type === "expense") {
          totalExpense += amt;
          expenseByCategory[tx.category] = (expenseByCategory[tx.category] || 0) + amt;
        }
      }

      res.json({
        success: true,
        data: {
          month,
          totalIncome,
          totalExpense,
          netBalance: totalIncome - totalExpense,
          totalWalletBalance,
          transactionCount: monthTxs.length,
          expenseByCategory,
          incomeByCategory,
        },
      });
    } catch (err: any) {
      console.error("[External AI Summary] Error:", err);
      res.status(500).json({ success: false, error: "Failed to load financial summary." });
    }
  }
);

// 3. Read wallets with live calculated balances
app.get(
  "/api/external/wallets",
  authenticateExternalAIToken,
  requirePermission("read_wallets"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const db = getServerDb();

      const [walletSnap, txSnap] = await Promise.all([
        getDocs(collection(db, "users", ctx.userDocId, "wallets")),
        getDocs(collection(db, "users", ctx.userDocId, "transactions")),
      ]);

      const wallets: any[] = [];
      walletSnap.forEach((d) => wallets.push(d.data()));
      const transactions: any[] = [];
      txSnap.forEach((d) => transactions.push(d.data()));

      const balances = computeWalletBalances(wallets, transactions);

      const enriched = wallets
        .sort((a, b) => (a.sortOrder ?? 9999) - (b.sortOrder ?? 9999))
        .map((w) => ({
          id: w.id,
          name: w.name,
          type: w.type,
          icon: w.icon,
          initialBalance: Number(w.initialBalance) || 0,
          currentBalance: balances[w.id] ?? 0,
          targetAmount: w.targetAmount ?? null,
          dueDate: w.dueDate ?? null,
          excludeFromTotal: !!w.excludeFromTotal,
          isDefault: !!w.isDefault,
        }));

      res.json({ success: true, count: enriched.length, data: enriched });
    } catch (err: any) {
      console.error("[External AI Wallets] Error:", err);
      res.status(500).json({ success: false, error: "Failed to load wallets." });
    }
  }
);

// 4. Read transactions (excludes heavy base64 images by default)
app.get(
  "/api/external/transactions",
  authenticateExternalAIToken,
  requirePermission("read_transactions"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const db = getServerDb();

      const monthFilter = isValidMonthStr(req.query.month) ? req.query.month : "";
      const typeFilter = typeof req.query.type === "string" && VALID_AI_TX_TYPES.has(req.query.type) ? req.query.type : "";
      const categoryFilter = sanitizeString(req.query.category, 100);
      const includeImages = req.query.includeImages === "true";
      const rawLimit = parseInt(String(req.query.limit || "100"), 10);
      const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 500) : 100;

      const txSnap = await getDocs(collection(db, "users", ctx.userDocId, "transactions"));
      let items: any[] = [];
      txSnap.forEach((d) => items.push(d.data()));

      if (monthFilter) {
        items = items.filter((t) => typeof t.date === "string" && t.date.startsWith(monthFilter));
      }
      if (typeFilter) {
        items = items.filter((t) => t.type === typeFilter);
      }
      if (categoryFilter) {
        items = items.filter((t) => t.category === categoryFilter);
      }

      items.sort((a, b) => {
        const cmpDate = String(b.date || "").localeCompare(String(a.date || ""));
        if (cmpDate !== 0) return cmpDate;
        return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
      });

      const sliced = items.slice(0, limit).map((t) => {
        if (includeImages) return t;
        const { imageUrl, ...rest } = t;
        return { ...rest, hasImage: !!imageUrl };
      });

      res.json({ success: true, total: items.length, count: sliced.length, data: sliced });
    } catch (err: any) {
      console.error("[External AI Transactions GET] Error:", err);
      res.status(500).json({ success: false, error: "Failed to load transactions." });
    }
  }
);

// 5. Create transaction (automatically stamped with AI source attribution)
app.post(
  "/api/external/transactions",
  authenticateExternalAIToken,
  requirePermission("write_transactions"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const db = getServerDb();
      const body = req.body || {};

      const type = typeof body.type === "string" ? body.type.trim() : "";
      if (!VALID_AI_TX_TYPES.has(type)) {
        return res.status(400).json({
          success: false,
          error: "Invalid 'type'. Must be 'income', 'expense', or 'transfer'.",
        });
      }

      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000) {
        return res.status(400).json({
          success: false,
          error: "Invalid 'amount'. Must be a positive finite number.",
        });
      }

      const category =
        sanitizeString(body.category, 100) ||
        (type === "transfer" ? "โอนเงินระหว่างกระเป๋า" : type === "income" ? "เงินเดือนและรายได้" : "อื่นๆ");
      const merchantName = sanitizeString(body.merchantName, 200) || category;
      const bkk = getBangkokParts(new Date());
      const date = isValidDateStr(body.date) ? body.date : bkk.dateStr;
      const time = isValidTimeStr(body.time)
        ? body.time
        : `${String(bkk.hour).padStart(2, "0")}:${String(bkk.minute).padStart(2, "0")}`;
      const note = sanitizeString(body.note, 500) || undefined;

      // Resolve walletId (validate if provided, otherwise fall back to default/first wallet)
      const walletSnap = await getDocs(collection(db, "users", ctx.userDocId, "wallets"));
      const wallets: any[] = [];
      walletSnap.forEach((d) => wallets.push(d.data()));

      let walletId = sanitizeString(body.walletId, 128);
      if (walletId) {
        const exists = wallets.some((w) => w.id === walletId);
        if (!exists) {
          return res.status(400).json({ success: false, error: `Wallet '${walletId}' not found.` });
        }
      } else {
        const defaultW = wallets.find((w) => w.isDefault) || wallets[0];
        walletId = defaultW ? defaultW.id : "";
      }

      let toWalletId: string | undefined;
      if (type === "transfer") {
        const candidateTo = sanitizeString(body.toWalletId, 128);
        if (!candidateTo || !wallets.some((w) => w.id === candidateTo)) {
          return res.status(400).json({
            success: false,
            error: "Transfer requires a valid 'toWalletId' belonging to this user.",
          });
        }
        if (candidateTo === walletId) {
          return res.status(400).json({
            success: false,
            error: "Transfer source 'walletId' and destination 'toWalletId' must be different.",
          });
        }
        toWalletId = candidateTo;
      }

      const txId = `tx-ai-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;

      // Optional debt link (requires write_debts permission)
      let debtId: string | undefined;
      let principalAmount: number | undefined;
      let interestAmount: number | undefined;
      let debtPaymentId: string | undefined;

      if (typeof body.debtId === "string" && body.debtId.trim()) {
        if (!ctx.permissions.includes("write_debts")) {
          return res.status(403).json({
            success: false,
            error: "Linking a transaction to a debt requires 'write_debts' permission.",
          });
        }
        const candidateDebtId = sanitizeString(body.debtId, 128);
        const debtRef = doc(db, "users", ctx.userDocId, "debts", candidateDebtId);
        const debtSnap = await getDoc(debtRef);
        if (!debtSnap.exists()) {
          return res.status(400).json({ success: false, error: `Debt '${candidateDebtId}' not found.` });
        }
        const debtData = debtSnap.data() as any;
        debtId = candidateDebtId;

        const rawPrincipal = body.principalAmount !== undefined ? Number(body.principalAmount) : amount;
        const rawInterest = body.interestAmount !== undefined ? Number(body.interestAmount) : Math.max(0, amount - rawPrincipal);
        principalAmount = Number.isFinite(rawPrincipal) && rawPrincipal >= 0 ? rawPrincipal : amount;
        interestAmount = Number.isFinite(rawInterest) && rawInterest >= 0 ? rawInterest : 0;

        const newRemaining = Math.max(0, (Number(debtData.remainingAmount) || 0) - principalAmount);
        await setDoc(
          debtRef,
          cleanObjectForServerFirestore({
            ...debtData,
            remainingAmount: newRemaining,
            status: newRemaining <= 0 ? "paid" : "active",
          })
        );

        debtPaymentId = `pay-ai-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
        const paymentObj = cleanObjectForServerFirestore({
          id: debtPaymentId,
          debtId,
          transactionId: txId,
          amount,
          principalAmount,
          interestAmount,
          walletId,
          date,
          note: note || `ชำระหนี้โดย AI: ${ctx.tokenName}`,
          createdAt: new Date().toISOString(),
          createdByAI: true,
          sourceType: "ai",
          sourceAiName: ctx.tokenName,
          sourceAiTokenId: ctx.tokenId,
          recordedByName: ctx.tokenName,
          recordedByRole: "ai",
          recordedByMethod: "api",
        });
        await setDoc(doc(db, "users", ctx.userDocId, "debt_payments", debtPaymentId), paymentObj);
      }

      // Stamp authoritative AI provenance from the verified token (never trust body)
      const newTx = cleanObjectForServerFirestore({
        id: txId,
        type,
        amount,
        category,
        merchantName,
        date,
        time,
        note,
        walletId: walletId || undefined,
        toWalletId,
        debtId,
        debtPaymentId,
        principalAmount,
        interestAmount,
        createdAt: new Date().toISOString(),
        createdByAI: true,
        sourceType: "ai" as const,
        sourceAiName: ctx.tokenName,
        sourceAiTokenId: ctx.tokenId,
        recordedByName: ctx.tokenName,
        recordedByRole: "ai" as const,
        recordedByMethod: "api" as const,
      });

      await setDoc(doc(db, "users", ctx.userDocId, "transactions", txId), newTx);

      logAIAudit(ctx, {
        action: "create",
        resource: "transactions",
        resourceId: txId,
        method: "POST",
        endpoint: "/api/external/transactions",
        summary: `เพิ่มรายการ${type === "income" ? "รายรับ" : type === "expense" ? "รายจ่าย" : "โอนเงิน"} ฿${amount.toLocaleString()} (${category})`,
        afterData: newTx,
      });

      res.status(201).json({ success: true, data: newTx });
    } catch (err: any) {
      console.error("[External AI Transactions POST] Error:", err);
      res.status(500).json({ success: false, error: "Failed to create transaction." });
    }
  }
);

// 6. Read debts & payments
app.get(
  "/api/external/debts",
  authenticateExternalAIToken,
  requirePermission("read_debts"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const db = getServerDb();
      const statusFilter = req.query.status === "active" || req.query.status === "paid" ? req.query.status : "";

      const [debtsSnap, paymentsSnap] = await Promise.all([
        getDocs(collection(db, "users", ctx.userDocId, "debts")),
        getDocs(collection(db, "users", ctx.userDocId, "debt_payments")),
      ]);

      let debts: any[] = [];
      debtsSnap.forEach((d) => debts.push(d.data()));
      if (statusFilter) {
        debts = debts.filter((d) => d.status === statusFilter);
      }

      const payments: any[] = [];
      paymentsSnap.forEach((d) => payments.push(d.data()));
      payments.sort((a, b) => String(b.date || "").localeCompare(String(a.date || "")));

      const totalBorrowedRemaining = debts
        .filter((d) => d.type === "borrowed" && d.status === "active")
        .reduce((sum, d) => sum + (Number(d.remainingAmount) || 0), 0);
      const totalLentRemaining = debts
        .filter((d) => d.type === "lent" && d.status === "active")
        .reduce((sum, d) => sum + (Number(d.remainingAmount) || 0), 0);

      res.json({
        success: true,
        data: {
          summary: {
            totalBorrowedRemaining,
            totalLentRemaining,
            activeCount: debts.filter((d) => d.status === "active").length,
          },
          debts,
          payments: payments.slice(0, 100),
        },
      });
    } catch (err: any) {
      console.error("[External AI Debts GET] Error:", err);
      res.status(500).json({ success: false, error: "Failed to load debts." });
    }
  }
);

// 7. Create debt contract
app.post(
  "/api/external/debts",
  authenticateExternalAIToken,
  requirePermission("write_debts"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const db = getServerDb();
      const body = req.body || {};

      const type = typeof body.type === "string" ? body.type.trim() : "";
      if (!VALID_DEBT_TYPES.has(type)) {
        return res.status(400).json({ success: false, error: "Invalid 'type'. Must be 'borrowed' or 'lent'." });
      }

      const creditorDebtorName = sanitizeString(body.creditorDebtorName, 160);
      if (!creditorDebtorName) {
        return res.status(400).json({ success: false, error: "Missing 'creditorDebtorName'." });
      }

      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000) {
        return res.status(400).json({ success: false, error: "Invalid 'amount'. Must be a positive finite number." });
      }

      const debtId = `debt-ai-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
      const newDebt = cleanObjectForServerFirestore({
        id: debtId,
        type,
        creditorDebtorName,
        category: sanitizeString(body.category, 100) || "อื่นๆ",
        amount,
        remainingAmount: Number.isFinite(Number(body.remainingAmount)) && Number(body.remainingAmount) >= 0
          ? Number(body.remainingAmount)
          : amount,
        description: sanitizeString(body.description, 500) || undefined,
        dueDate: isValidDateStr(body.dueDate) ? body.dueDate : undefined,
        status: "active",
        loanTermType: body.loanTermType === "long_term" ? "long_term" : "short_term",
        interestType: ["none", "flat_rate", "effective_rate", "step_rate"].includes(body.interestType)
          ? body.interestType
          : "none",
        interestRate: Number.isFinite(Number(body.interestRate)) ? Number(body.interestRate) : 0,
        interestRatePeriod: body.interestRatePeriod === "month" ? "month" : "year",
        minimumMonthlyPayment: Number.isFinite(Number(body.minimumMonthlyPayment)) && Number(body.minimumMonthlyPayment) > 0
          ? Number(body.minimumMonthlyPayment)
          : undefined,
        createdAt: new Date().toISOString(),
        createdByAI: true,
        sourceType: "ai" as const,
        sourceAiName: ctx.tokenName,
        sourceAiTokenId: ctx.tokenId,
        recordedByName: ctx.tokenName,
        recordedByRole: "ai" as const,
        recordedByMethod: "api" as const,
      });

      await setDoc(doc(db, "users", ctx.userDocId, "debts", debtId), newDebt);
      logAIAudit(ctx, {
        action: "create",
        resource: "debts",
        resourceId: debtId,
        method: "POST",
        endpoint: "/api/external/debts",
        summary: `สร้างสัญญาหนี้สิน "${newDebt.creditorDebtorName}" ฿${newDebt.amount.toLocaleString()}`,
        afterData: newDebt,
      });
      res.status(201).json({ success: true, data: newDebt });
    } catch (err: any) {
      console.error("[External AI Debts POST] Error:", err);
      res.status(500).json({ success: false, error: "Failed to create debt." });
    }
  }
);

// 8. Record debt payment
app.post(
  "/api/external/debts/:debtId/payments",
  authenticateExternalAIToken,
  requirePermission("write_debts"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const db = getServerDb();
      const debtId = sanitizeString(req.params.debtId, 128);
      if (!debtId || !/^[a-zA-Z0-9_\-]+$/.test(debtId)) {
        return res.status(400).json({ success: false, error: "Invalid debtId." });
      }

      const debtRef = doc(db, "users", ctx.userDocId, "debts", debtId);
      const debtSnap = await getDoc(debtRef);
      if (!debtSnap.exists()) {
        return res.status(404).json({ success: false, error: "Debt not found." });
      }
      const debtData = debtSnap.data() as any;

      const body = req.body || {};
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0 || amount > 1000000000) {
        return res.status(400).json({ success: false, error: "Invalid 'amount'." });
      }

      const rawPrincipal = body.principalAmount !== undefined ? Number(body.principalAmount) : amount;
      const rawInterest = body.interestAmount !== undefined ? Number(body.interestAmount) : Math.max(0, amount - rawPrincipal);
      const principalAmount = Number.isFinite(rawPrincipal) && rawPrincipal >= 0 ? rawPrincipal : amount;
      const interestAmount = Number.isFinite(rawInterest) && rawInterest >= 0 ? rawInterest : 0;

      const bkk = getBangkokParts(new Date());
      const date = isValidDateStr(body.date) ? body.date : bkk.dateStr;
      const walletId = sanitizeString(body.walletId, 128);
      const note = sanitizeString(body.note, 500) || undefined;

      const paymentId = `pay-ai-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
      let txId: string | undefined;

      if (walletId) {
        const walletSnap = await getDocs(collection(db, "users", ctx.userDocId, "wallets"));
        let found = false;
        walletSnap.forEach((d) => {
          if (d.id === walletId || d.data().id === walletId) found = true;
        });
        if (!found) {
          return res.status(400).json({ success: false, error: `Wallet '${walletId}' not found.` });
        }

        txId = `tx-ai-${Date.now()}-${crypto.randomBytes(4).toString("hex")}`;
        const isBorrowed = debtData.type === "borrowed";
        const linkedTx = cleanObjectForServerFirestore({
          id: txId,
          type: isBorrowed ? "expense" : "income",
          amount,
          category: "ชำระหนี้",
          merchantName: isBorrowed
            ? `ชำระหนี้คืนแก่ ${debtData.creditorDebtorName}`
            : `รับชำระหนี้คืนจาก ${debtData.creditorDebtorName}`,
          date,
          time: `${String(bkk.hour).padStart(2, "0")}:${String(bkk.minute).padStart(2, "0")}`,
          note: note || `ชำระหนี้ (เงินต้น ฿${principalAmount.toLocaleString()}, ดอกเบี้ย ฿${interestAmount.toLocaleString()})`,
          walletId,
          debtId,
          debtPaymentId: paymentId,
          principalAmount,
          interestAmount,
          createdAt: new Date().toISOString(),
          createdByAI: true,
          sourceType: "ai" as const,
          sourceAiName: ctx.tokenName,
          sourceAiTokenId: ctx.tokenId,
          recordedByName: ctx.tokenName,
          recordedByRole: "ai" as const,
          recordedByMethod: "api" as const,
        });
        await setDoc(doc(db, "users", ctx.userDocId, "transactions", txId), linkedTx);
      }

      const newRemaining = Math.max(0, (Number(debtData.remainingAmount) || 0) - principalAmount);
      const updatedDebt = cleanObjectForServerFirestore({
        ...debtData,
        remainingAmount: newRemaining,
        status: newRemaining <= 0 ? "paid" : "active",
      });

      const paymentObj = cleanObjectForServerFirestore({
        id: paymentId,
        debtId,
        transactionId: txId,
        amount,
        principalAmount,
        interestAmount,
        walletId: walletId || "",
        date,
        note,
        createdAt: new Date().toISOString(),
        createdByAI: true,
        sourceType: "ai" as const,
        sourceAiName: ctx.tokenName,
        sourceAiTokenId: ctx.tokenId,
        recordedByName: ctx.tokenName,
        recordedByRole: "ai" as const,
        recordedByMethod: "api" as const,
      });

      await Promise.all([
        setDoc(debtRef, updatedDebt),
        setDoc(doc(db, "users", ctx.userDocId, "debt_payments", paymentId), paymentObj),
      ]);

      logAIAudit(ctx, {
        action: "create",
        resource: "debt_payments",
        resourceId: paymentId,
        method: "POST",
        endpoint: `/api/external/debts/${debtId}/payments`,
        summary: `บันทึกชำระหนี้ "${debtData.creditorDebtorName || debtId}" ฿${amount.toLocaleString()} (ต้น ฿${principalAmount.toLocaleString()} / ดอก ฿${interestAmount.toLocaleString()})`,
        beforeData: { debtRemainingAmount: debtData.remainingAmount, debtStatus: debtData.status },
        afterData: paymentObj,
      });

      res.status(201).json({ success: true, data: { payment: paymentObj, debt: updatedDebt } });
    } catch (err: any) {
      console.error("[External AI Debt Payment POST] Error:", err);
      res.status(500).json({ success: false, error: "Failed to record debt payment." });
    }
  }
);

// 9. Read monthly goals
app.get(
  "/api/external/goals",
  authenticateExternalAIToken,
  requirePermission("read_goals"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const db = getServerDb();
      const monthFilter = isValidMonthStr(req.query.month) ? req.query.month : "";

      const snap = await getDocs(collection(db, "users", ctx.userDocId, "monthly_goals"));
      let items: any[] = [];
      snap.forEach((d) => items.push(d.data()));
      if (monthFilter) {
        items = items.filter((g) => g.month === monthFilter);
      }

      res.json({ success: true, count: items.length, data: items });
    } catch (err: any) {
      console.error("[External AI Goals GET] Error:", err);
      res.status(500).json({ success: false, error: "Failed to load goals." });
    }
  }
);

// 10. Read utility bills, vehicles, and AC services
app.get(
  "/api/external/services",
  authenticateExternalAIToken,
  requirePermission("read_services"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const db = getServerDb();

      const [billSnap, vehSnap, acSnap] = await Promise.all([
        getDocs(collection(db, "users", ctx.userDocId, "utility_bills")),
        getDocs(collection(db, "users", ctx.userDocId, "vehicles")),
        getDocs(collection(db, "users", ctx.userDocId, "ac_services")),
      ]);

      const utilityBills: any[] = [];
      billSnap.forEach((d) => utilityBills.push(d.data()));
      const vehicles: any[] = [];
      vehSnap.forEach((d) => vehicles.push(d.data()));
      const acServices: any[] = [];
      acSnap.forEach((d) => acServices.push(d.data()));

      res.json({
        success: true,
        data: { utilityBills, vehicles, acServices },
      });
    } catch (err: any) {
      console.error("[External AI Services GET] Error:", err);
      res.status(500).json({ success: false, error: "Failed to load services data." });
    }
  }
);

// 11. Read salary config & logs
app.get(
  "/api/external/salary",
  authenticateExternalAIToken,
  requirePermission("read_salary"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const db = getServerDb();
      const monthFilter = isValidMonthStr(req.query.month) ? req.query.month : "";

      const [cfgSnap, logsSnap, adjSnap] = await Promise.all([
        getDocs(collection(db, "users", ctx.userDocId, "salary_config")),
        getDocs(collection(db, "users", ctx.userDocId, "salary_daily_logs")),
        getDocs(collection(db, "users", ctx.userDocId, "salary_custom_adjustments")),
      ]);

      const configs: any[] = [];
      cfgSnap.forEach((d) => configs.push({ id: d.id, ...d.data() }));
      let dailyLogs: any[] = [];
      logsSnap.forEach((d) => dailyLogs.push({ id: d.id, ...d.data() }));
      let customAdjustments: any[] = [];
      adjSnap.forEach((d) => customAdjustments.push({ id: d.id, ...d.data() }));

      if (monthFilter) {
        dailyLogs = dailyLogs.filter((l) => l.id.includes(monthFilter));
        customAdjustments = customAdjustments.filter((a) => a.id.includes(monthFilter));
      }

      res.json({
        success: true,
        data: { configs, dailyLogs, customAdjustments },
      });
    } catch (err: any) {
      console.error("[External AI Salary GET] Error:", err);
      res.status(500).json({ success: false, error: "Failed to load salary data." });
    }
  }
);

// Token-based sign-in endpoint (rate-limited per IP, never returns secrets or raw tokens)
const tokenLoginFailures = new Map<string, number[]>();
const TOKEN_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const TOKEN_LOGIN_MAX_FAILURES = 15;

function getClientIp(req: express.Request): string {
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) {
    return xff.split(",")[0].trim();
  }
  return req.socket?.remoteAddress || "unknown";
}

function isTokenLoginRateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (tokenLoginFailures.get(ip) || []).filter((ts) => now - ts < TOKEN_LOGIN_WINDOW_MS);
  if (recent.length > 0) {
    tokenLoginFailures.set(ip, recent);
  } else {
    tokenLoginFailures.delete(ip);
  }
  return recent.length >= TOKEN_LOGIN_MAX_FAILURES;
}

function recordTokenLoginFailure(ip: string): void {
  const now = Date.now();
  const recent = (tokenLoginFailures.get(ip) || []).filter((ts) => now - ts < TOKEN_LOGIN_WINDOW_MS);
  recent.push(now);
  tokenLoginFailures.set(ip, recent);
  if (tokenLoginFailures.size > 5000) {
    const oldestKey = tokenLoginFailures.keys().next().value;
    if (oldestKey) tokenLoginFailures.delete(oldestKey);
  }
}

app.post("/api/auth/token-login", async (req: express.Request, res: express.Response) => {
  const ip = getClientIp(req);
  if (isTokenLoginRateLimited(ip)) {
    return res.status(429).json({
      success: false,
      error: "มีการลองใช้ Token ผิดพลาดหลายครั้ง กรุณารอสักครู่แล้วลองใหม่อีกครั้ง",
    });
  }

  try {
    const rawToken = extractRawAIToken(req);
    if (!rawToken || !rawToken.startsWith("fai_") || rawToken.length < 20 || rawToken.length > 200) {
      recordTokenLoginFailure(ip);
      return res.status(401).json({
        success: false,
        error: "รูปแบบ Token ไม่ถูกต้อง (ต้องขึ้นต้นด้วย fai_)",
      });
    }

    const tokenHash = sha256Hex(rawToken);
    const db = getServerDb();

    const indexRef = doc(db, "ai_token_index", tokenHash);
    const indexSnap = await getDoc(indexRef);
    if (!indexSnap.exists()) {
      recordTokenLoginFailure(ip);
      return res.status(401).json({
        success: false,
        error: "Token ไม่ถูกต้อง หรือถูกเพิกถอนแล้ว",
      });
    }

    const indexData = indexSnap.data() as { userDocId?: string; tokenId?: string; isActive?: boolean };
    if (!indexData.userDocId || !indexData.tokenId || indexData.isActive === false) {
      recordTokenLoginFailure(ip);
      return res.status(401).json({
        success: false,
        error: "Token นี้ถูกปิดใช้งานหรือเพิกถอนแล้ว",
      });
    }

    const tokenRef = doc(db, "users", indexData.userDocId, "ai_tokens", indexData.tokenId);
    const tokenSnap = await getDoc(tokenRef);
    if (!tokenSnap.exists()) {
      recordTokenLoginFailure(ip);
      return res.status(401).json({
        success: false,
        error: "ไม่พบข้อมูล Token ในระบบ",
      });
    }

    const tokenData = tokenSnap.data() as any;
    const reqUserAgent = typeof req.headers["user-agent"] === "string" ? req.headers["user-agent"] : "";
    if (!tokenData.isActive || !safeHashEqual(tokenData.tokenHash || "", tokenHash)) {
      recordTokenLoginFailure(ip);
      logServerAccess(indexData.userDocId, {
        actorName: sanitizeString(tokenData.name, 80) || "External AI",
        actorRole: "ai",
        method: "token",
        status: "failed",
        summary: `พยายามลงชื่อเข้าใช้ด้วย Token ที่ถูกปิดใช้งาน ("${sanitizeString(tokenData.name, 80) || "AI"}")`,
        tokenId: indexData.tokenId,
        tokenName: sanitizeString(tokenData.name, 80) || undefined,
        userAgent: reqUserAgent,
      });
      return res.status(401).json({
        success: false,
        error: "Token นี้ถูกปิดใช้งานหรือไม่ถูกต้อง",
      });
    }

    const todayStr = getBangkokParts(new Date()).dateStr;
    if (tokenData.expiresAt && isValidDateStr(tokenData.expiresAt) && tokenData.expiresAt < todayStr) {
      recordTokenLoginFailure(ip);
      logServerAccess(indexData.userDocId, {
        actorName: sanitizeString(tokenData.name, 80) || "External AI",
        actorRole: "ai",
        method: "token",
        status: "failed",
        summary: `พยายามลงชื่อเข้าใช้ด้วย Token ที่หมดอายุแล้ว ("${sanitizeString(tokenData.name, 80) || "AI"}")`,
        tokenId: indexData.tokenId,
        tokenName: sanitizeString(tokenData.name, 80) || undefined,
        userAgent: reqUserAgent,
      });
      return res.status(401).json({
        success: false,
        error: `Token นี้หมดอายุแล้วเมื่อวันที่ ${tokenData.expiresAt}`,
      });
    }

    // Load user document solely to retrieve display username (never expose pin/password)
    const userSnap = await getDoc(doc(db, "users", indexData.userDocId));
    if (!userSnap.exists()) {
      recordTokenLoginFailure(ip);
      return res.status(401).json({
        success: false,
        error: "ไม่พบบัญชีผู้ใช้ที่ผูกกับ Token นี้",
      });
    }

    const userData = userSnap.data() as { username?: string };
    const displayUsername = sanitizeString(userData.username, 80) || indexData.userDocId;
    const tokenName = sanitizeString(tokenData.name, 80) || "External AI";
    const permissions = Array.isArray(tokenData.permissions)
      ? tokenData.permissions.filter((p: unknown): p is string => typeof p === "string")
      : [];

    tokenLoginFailures.delete(ip);

    // Update usage metrics asynchronously
    updateDoc(tokenRef, {
      lastUsedAt: new Date().toISOString(),
      usageCount: increment(1),
    }).catch(() => {});

    logAIAudit(
      { userDocId: indexData.userDocId, tokenId: indexData.tokenId, tokenName },
      {
        action: "login",
        resource: "auth",
        method: "POST",
        endpoint: "/api/auth/token-login",
        summary: `ลงชื่อเข้าใช้หน้าเว็บด้วย Token "${tokenName}"`,
      }
    );

    logServerAccess(indexData.userDocId, {
      actorName: tokenName,
      actorRole: "ai",
      method: "token",
      status: "success",
      summary: `เข้าสู่ระบบหน้าเว็บด้วย AI Token "${tokenName}" (บัญชี ${displayUsername})`,
      tokenId: indexData.tokenId,
      tokenName,
      userAgent: reqUserAgent,
    });

    return res.json({
      success: true,
      data: {
        username: displayUsername,
        userDocId: indexData.userDocId,
        tokenId: indexData.tokenId,
        tokenName,
        permissions,
        expiresAt: tokenData.expiresAt || null,
      },
    });
  } catch (err: any) {
    console.error("[Token Login] Error:", err);
    return res.status(500).json({
      success: false,
      error: "ไม่สามารถตรวจสอบ Token ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง",
    });
  }
});

// =========================================================================
// Full Secretary CRUD + Sandbox APIs (strictly scoped, audited, no Settings/PIN access)
// =========================================================================

function isSafeDocId(id: unknown): id is string {
  return typeof id === "string" && /^[a-zA-Z0-9_\-]{1,128}$/.test(id);
}

// Transactions: UPDATE
app.put(
  "/api/external/transactions/:txId",
  authenticateExternalAIToken,
  requirePermission("edit_transactions"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const txId = req.params.txId;
      if (!isSafeDocId(txId)) return res.status(400).json({ success: false, error: "Invalid txId." });

      const db = getServerDb();
      const txRef = doc(db, "users", ctx.userDocId, "transactions", txId);
      const txSnap = await getDoc(txRef);
      if (!txSnap.exists()) return res.status(404).json({ success: false, error: "Transaction not found." });

      const beforeTx = txSnap.data() as any;
      const body = req.body || {};

      const nextType = body.type !== undefined ? String(body.type).trim() : beforeTx.type;
      if (!VALID_AI_TX_TYPES.has(nextType)) {
        return res.status(400).json({ success: false, error: "Invalid 'type'." });
      }

      const nextAmount = body.amount !== undefined ? Number(body.amount) : Number(beforeTx.amount);
      if (!Number.isFinite(nextAmount) || nextAmount <= 0 || nextAmount > 1000000000) {
        return res.status(400).json({ success: false, error: "Invalid 'amount'." });
      }

      const updatedTx = cleanObjectForServerFirestore({
        ...beforeTx,
        type: nextType,
        amount: nextAmount,
        category: body.category !== undefined ? sanitizeString(body.category, 100) || beforeTx.category : beforeTx.category,
        merchantName: body.merchantName !== undefined ? sanitizeString(body.merchantName, 200) || beforeTx.merchantName : beforeTx.merchantName,
        date: isValidDateStr(body.date) ? body.date : beforeTx.date,
        time: isValidTimeStr(body.time) ? body.time : beforeTx.time,
        note: body.note !== undefined ? sanitizeString(body.note, 500) || undefined : beforeTx.note,
        walletId: body.walletId !== undefined ? sanitizeString(body.walletId, 128) || undefined : beforeTx.walletId,
        toWalletId: nextType === "transfer"
          ? (body.toWalletId !== undefined ? sanitizeString(body.toWalletId, 128) || undefined : beforeTx.toWalletId)
          : undefined,
        updatedByName: ctx.tokenName,
        updatedByRole: "ai" as const,
        updatedByMethod: "api" as const,
        updatedAt: new Date().toISOString(),
      });

      await setDoc(txRef, updatedTx);

      logAIAudit(ctx, {
        action: "update",
        resource: "transactions",
        resourceId: txId,
        method: "PUT",
        endpoint: `/api/external/transactions/${txId}`,
        summary: `แก้ไขรายการ "${updatedTx.merchantName}" (฿${Number(beforeTx.amount).toLocaleString()} → ฿${nextAmount.toLocaleString()})`,
        beforeData: beforeTx,
        afterData: updatedTx,
      });

      res.json({ success: true, data: updatedTx });
    } catch (err: any) {
      console.error("[External AI Transactions PUT] Error:", err);
      res.status(500).json({ success: false, error: "Failed to update transaction." });
    }
  }
);

// Transactions: DELETE (with automatic linked debt payment reversal)
app.delete(
  "/api/external/transactions/:txId",
  authenticateExternalAIToken,
  requirePermission("delete_transactions"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const txId = req.params.txId;
      if (!isSafeDocId(txId)) return res.status(400).json({ success: false, error: "Invalid txId." });

      const db = getServerDb();
      const txRef = doc(db, "users", ctx.userDocId, "transactions", txId);
      const txSnap = await getDoc(txRef);
      if (!txSnap.exists()) return res.status(404).json({ success: false, error: "Transaction not found." });

      const beforeTx = txSnap.data() as any;

      // Reverse linked debt payment if present
      if (beforeTx.debtId) {
        const debtRef = doc(db, "users", ctx.userDocId, "debts", beforeTx.debtId);
        const debtSnap = await getDoc(debtRef);
        if (debtSnap.exists()) {
          const debtData = debtSnap.data() as any;
          const principalPaid = beforeTx.principalAmount !== undefined ? Number(beforeTx.principalAmount) : Number(beforeTx.amount) || 0;
          const revertedRemaining = Math.min(Number(debtData.amount) || 0, (Number(debtData.remainingAmount) || 0) + principalPaid);
          await setDoc(
            debtRef,
            cleanObjectForServerFirestore({
              ...debtData,
              remainingAmount: revertedRemaining,
              status: revertedRemaining > 0 ? "active" : "paid",
            })
          );
        }
        if (beforeTx.debtPaymentId && isSafeDocId(beforeTx.debtPaymentId)) {
          await deleteDoc(doc(db, "users", ctx.userDocId, "debt_payments", beforeTx.debtPaymentId)).catch(() => {});
        }
      }

      await deleteDoc(txRef);

      logAIAudit(ctx, {
        action: "delete",
        resource: "transactions",
        resourceId: txId,
        method: "DELETE",
        endpoint: `/api/external/transactions/${txId}`,
        summary: `ลบรายการ "${beforeTx.merchantName || beforeTx.category}" ฿${Number(beforeTx.amount || 0).toLocaleString()}`,
        beforeData: beforeTx,
      });

      res.json({ success: true, deletedId: txId });
    } catch (err: any) {
      console.error("[External AI Transactions DELETE] Error:", err);
      res.status(500).json({ success: false, error: "Failed to delete transaction." });
    }
  }
);

// Wallets: CREATE / UPDATE / DELETE
app.post(
  "/api/external/wallets",
  authenticateExternalAIToken,
  requirePermission("write_wallets"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const body = req.body || {};
      const name = sanitizeString(body.name, 80);
      if (!name) return res.status(400).json({ success: false, error: "Missing wallet 'name'." });

      const validTypes = new Set(["cash", "bank", "credit", "other", "saving"]);
      const type = validTypes.has(body.type) ? body.type : "bank";
      const initialBalance = Number.isFinite(Number(body.initialBalance)) ? Number(body.initialBalance) : 0;
      const walletId = `wallet-ai-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;

      const newWallet = cleanObjectForServerFirestore({
        id: walletId,
        name,
        type,
        initialBalance,
        icon: sanitizeString(body.icon, 20) || "Wallet",
        color: sanitizeString(body.color, 60) || "from-indigo-500 to-blue-600",
        accountNumber: sanitizeString(body.accountNumber, 40) || undefined,
        targetAmount: Number.isFinite(Number(body.targetAmount)) && Number(body.targetAmount) > 0 ? Number(body.targetAmount) : undefined,
        dueDate: isValidDateStr(body.dueDate) ? body.dueDate : undefined,
        excludeFromTotal: Boolean(body.excludeFromTotal),
        createdAt: new Date().toISOString(),
      });

      const db = getServerDb();
      await setDoc(doc(db, "users", ctx.userDocId, "wallets", walletId), newWallet);

      logAIAudit(ctx, {
        action: "create",
        resource: "wallets",
        resourceId: walletId,
        method: "POST",
        endpoint: "/api/external/wallets",
        summary: `สร้างกระเป๋าเงิน "${name}" (ยอดตั้งต้น ฿${initialBalance.toLocaleString()})`,
        afterData: newWallet,
      });

      res.status(201).json({ success: true, data: newWallet });
    } catch (err: any) {
      console.error("[External AI Wallets POST] Error:", err);
      res.status(500).json({ success: false, error: "Failed to create wallet." });
    }
  }
);

app.put(
  "/api/external/wallets/:walletId",
  authenticateExternalAIToken,
  requirePermission("write_wallets"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const walletId = req.params.walletId;
      if (!isSafeDocId(walletId)) return res.status(400).json({ success: false, error: "Invalid walletId." });

      const db = getServerDb();
      const ref = doc(db, "users", ctx.userDocId, "wallets", walletId);
      const snap = await getDoc(ref);
      if (!snap.exists()) return res.status(404).json({ success: false, error: "Wallet not found." });

      const beforeData = snap.data() as any;
      const body = req.body || {};
      const updated = cleanObjectForServerFirestore({
        ...beforeData,
        name: body.name !== undefined ? sanitizeString(body.name, 80) || beforeData.name : beforeData.name,
        initialBalance: body.initialBalance !== undefined && Number.isFinite(Number(body.initialBalance)) ? Number(body.initialBalance) : beforeData.initialBalance,
        targetAmount: body.targetAmount !== undefined && Number.isFinite(Number(body.targetAmount)) ? Number(body.targetAmount) : beforeData.targetAmount,
        dueDate: isValidDateStr(body.dueDate) ? body.dueDate : beforeData.dueDate,
        accountNumber: body.accountNumber !== undefined ? sanitizeString(body.accountNumber, 40) || undefined : beforeData.accountNumber,
        excludeFromTotal: body.excludeFromTotal !== undefined ? Boolean(body.excludeFromTotal) : beforeData.excludeFromTotal,
      });

      await setDoc(ref, updated);

      logAIAudit(ctx, {
        action: "update",
        resource: "wallets",
        resourceId: walletId,
        method: "PUT",
        endpoint: `/api/external/wallets/${walletId}`,
        summary: `แก้ไขกระเป๋าเงิน "${updated.name}"`,
        beforeData,
        afterData: updated,
      });

      res.json({ success: true, data: updated });
    } catch (err: any) {
      console.error("[External AI Wallets PUT] Error:", err);
      res.status(500).json({ success: false, error: "Failed to update wallet." });
    }
  }
);

app.delete(
  "/api/external/wallets/:walletId",
  authenticateExternalAIToken,
  requirePermission("write_wallets"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const walletId = req.params.walletId;
      if (!isSafeDocId(walletId)) return res.status(400).json({ success: false, error: "Invalid walletId." });

      const db = getServerDb();
      const ref = doc(db, "users", ctx.userDocId, "wallets", walletId);
      const snap = await getDoc(ref);
      if (!snap.exists()) return res.status(404).json({ success: false, error: "Wallet not found." });

      const beforeData = snap.data() as any;
      await deleteDoc(ref);

      logAIAudit(ctx, {
        action: "delete",
        resource: "wallets",
        resourceId: walletId,
        method: "DELETE",
        endpoint: `/api/external/wallets/${walletId}`,
        summary: `ลบกระเป๋าเงิน "${beforeData.name || walletId}"`,
        beforeData,
      });

      res.json({ success: true, deletedId: walletId });
    } catch (err: any) {
      console.error("[External AI Wallets DELETE] Error:", err);
      res.status(500).json({ success: false, error: "Failed to delete wallet." });
    }
  }
);

// Debts: UPDATE / DELETE
app.put(
  "/api/external/debts/:debtId",
  authenticateExternalAIToken,
  requirePermission("edit_debts"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const debtId = req.params.debtId;
      if (!isSafeDocId(debtId)) return res.status(400).json({ success: false, error: "Invalid debtId." });

      const db = getServerDb();
      const ref = doc(db, "users", ctx.userDocId, "debts", debtId);
      const snap = await getDoc(ref);
      if (!snap.exists()) return res.status(404).json({ success: false, error: "Debt not found." });

      const beforeData = snap.data() as any;
      const body = req.body || {};
      const nextRemaining = body.remainingAmount !== undefined && Number.isFinite(Number(body.remainingAmount))
        ? Math.max(0, Number(body.remainingAmount))
        : Number(beforeData.remainingAmount);

      const updated = cleanObjectForServerFirestore({
        ...beforeData,
        creditorDebtorName: body.creditorDebtorName !== undefined ? sanitizeString(body.creditorDebtorName, 120) || beforeData.creditorDebtorName : beforeData.creditorDebtorName,
        category: body.category !== undefined ? sanitizeString(body.category, 80) : beforeData.category,
        description: body.description !== undefined ? sanitizeString(body.description, 400) || undefined : beforeData.description,
        amount: body.amount !== undefined && Number.isFinite(Number(body.amount)) && Number(body.amount) > 0 ? Number(body.amount) : beforeData.amount,
        remainingAmount: nextRemaining,
        dueDate: isValidDateStr(body.dueDate) ? body.dueDate : beforeData.dueDate,
        interestRate: body.interestRate !== undefined && Number.isFinite(Number(body.interestRate)) ? Number(body.interestRate) : beforeData.interestRate,
        minimumMonthlyPayment: body.minimumMonthlyPayment !== undefined && Number.isFinite(Number(body.minimumMonthlyPayment)) ? Number(body.minimumMonthlyPayment) : beforeData.minimumMonthlyPayment,
        status: nextRemaining <= 0 ? "paid" : body.status === "paid" ? "paid" : "active",
        updatedByName: ctx.tokenName,
        updatedByRole: "ai" as const,
        updatedByMethod: "api" as const,
        updatedAt: new Date().toISOString(),
      });

      await setDoc(ref, updated);

      logAIAudit(ctx, {
        action: "update",
        resource: "debts",
        resourceId: debtId,
        method: "PUT",
        endpoint: `/api/external/debts/${debtId}`,
        summary: `แก้ไขสัญญาหนี้ "${updated.creditorDebtorName}" (คงเหลือ ฿${nextRemaining.toLocaleString()})`,
        beforeData,
        afterData: updated,
      });

      res.json({ success: true, data: updated });
    } catch (err: any) {
      console.error("[External AI Debts PUT] Error:", err);
      res.status(500).json({ success: false, error: "Failed to update debt." });
    }
  }
);

app.delete(
  "/api/external/debts/:debtId",
  authenticateExternalAIToken,
  requirePermission("edit_debts"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const debtId = req.params.debtId;
      if (!isSafeDocId(debtId)) return res.status(400).json({ success: false, error: "Invalid debtId." });

      const db = getServerDb();
      const ref = doc(db, "users", ctx.userDocId, "debts", debtId);
      const snap = await getDoc(ref);
      if (!snap.exists()) return res.status(404).json({ success: false, error: "Debt not found." });

      const beforeData = snap.data() as any;
      await deleteDoc(ref);

      logAIAudit(ctx, {
        action: "delete",
        resource: "debts",
        resourceId: debtId,
        method: "DELETE",
        endpoint: `/api/external/debts/${debtId}`,
        summary: `ลบสัญญาหนี้ "${beforeData.creditorDebtorName || debtId}"`,
        beforeData,
      });

      res.json({ success: true, deletedId: debtId });
    } catch (err: any) {
      console.error("[External AI Debts DELETE] Error:", err);
      res.status(500).json({ success: false, error: "Failed to delete debt." });
    }
  }
);

// Debt Payment: UPDATE (adjusts debt remainingAmount delta and synced transaction)
app.put(
  "/api/external/debts/:debtId/payments/:paymentId",
  authenticateExternalAIToken,
  requirePermission("edit_debts"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const { debtId, paymentId } = req.params;
      if (!isSafeDocId(debtId) || !isSafeDocId(paymentId)) {
        return res.status(400).json({ success: false, error: "Invalid ID." });
      }

      const db = getServerDb();
      const payRef = doc(db, "users", ctx.userDocId, "debt_payments", paymentId);
      const paySnap = await getDoc(payRef);
      if (!paySnap.exists()) return res.status(404).json({ success: false, error: "Payment not found." });
      const beforePay = paySnap.data() as any;

      const body = req.body || {};
      const nextAmount = body.amount !== undefined ? Number(body.amount) : Number(beforePay.amount);
      if (!Number.isFinite(nextAmount) || nextAmount <= 0 || nextAmount > 1000000000) {
        return res.status(400).json({ success: false, error: "Invalid 'amount'." });
      }

      const oldPrincipal = beforePay.principalAmount !== undefined ? Number(beforePay.principalAmount) : Number(beforePay.amount) || 0;
      const nextPrincipal = body.principalAmount !== undefined && Number.isFinite(Number(body.principalAmount))
        ? Math.max(0, Number(body.principalAmount))
        : oldPrincipal;
      const nextInterest = body.interestAmount !== undefined && Number.isFinite(Number(body.interestAmount))
        ? Math.max(0, Number(body.interestAmount))
        : Math.max(0, nextAmount - nextPrincipal);

      const updatedPay = cleanObjectForServerFirestore({
        ...beforePay,
        amount: nextAmount,
        principalAmount: nextPrincipal,
        interestAmount: nextInterest,
        date: isValidDateStr(body.date) ? body.date : beforePay.date,
        note: body.note !== undefined ? sanitizeString(body.note, 500) || undefined : beforePay.note,
        walletId: body.walletId !== undefined ? sanitizeString(body.walletId, 128) : beforePay.walletId,
        updatedByName: ctx.tokenName,
        updatedByRole: "ai" as const,
        updatedByMethod: "api" as const,
        updatedAt: new Date().toISOString(),
      });

      const debtRef = doc(db, "users", ctx.userDocId, "debts", debtId);
      const debtSnap = await getDoc(debtRef);
      if (debtSnap.exists()) {
        const debtData = debtSnap.data() as any;
        const principalDelta = nextPrincipal - oldPrincipal;
        const updatedRemaining = Math.max(0, Math.min(Number(debtData.amount) || 0, (Number(debtData.remainingAmount) || 0) - principalDelta));
        await setDoc(
          debtRef,
          cleanObjectForServerFirestore({
            ...debtData,
            remainingAmount: updatedRemaining,
            status: updatedRemaining <= 0 ? "paid" : "active",
          })
        );
      }

      if (beforePay.transactionId && isSafeDocId(beforePay.transactionId)) {
        const txRef = doc(db, "users", ctx.userDocId, "transactions", beforePay.transactionId);
        const txSnap = await getDoc(txRef);
        if (txSnap.exists()) {
          const txData = txSnap.data() as any;
          await setDoc(
            txRef,
            cleanObjectForServerFirestore({
              ...txData,
              amount: nextAmount,
              principalAmount: nextPrincipal,
              interestAmount: nextInterest,
              date: updatedPay.date,
              note: updatedPay.note,
              updatedByName: ctx.tokenName,
              updatedByRole: "ai" as const,
              updatedByMethod: "api" as const,
              updatedAt: new Date().toISOString(),
            })
          );
        }
      }

      await setDoc(payRef, updatedPay);

      logAIAudit(ctx, {
        action: "update",
        resource: "debt_payments",
        resourceId: paymentId,
        method: "PUT",
        endpoint: `/api/external/debts/${debtId}/payments/${paymentId}`,
        summary: `แก้ไขประวัติชำระหนี้ (฿${Number(beforePay.amount || 0).toLocaleString()} → ฿${nextAmount.toLocaleString()})`,
        beforeData: beforePay,
        afterData: updatedPay,
      });

      res.json({ success: true, data: updatedPay });
    } catch (err: any) {
      console.error("[External AI Debt Payment PUT] Error:", err);
      res.status(500).json({ success: false, error: "Failed to update debt payment." });
    }
  }
);

// Debt Payment: DELETE (restores debt remainingAmount and removes linked transaction)
app.delete(
  "/api/external/debts/:debtId/payments/:paymentId",
  authenticateExternalAIToken,
  requirePermission("edit_debts"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const { debtId, paymentId } = req.params;
      if (!isSafeDocId(debtId) || !isSafeDocId(paymentId)) {
        return res.status(400).json({ success: false, error: "Invalid ID." });
      }

      const db = getServerDb();
      const payRef = doc(db, "users", ctx.userDocId, "debt_payments", paymentId);
      const paySnap = await getDoc(payRef);
      if (!paySnap.exists()) return res.status(404).json({ success: false, error: "Payment not found." });
      const beforePay = paySnap.data() as any;

      const debtRef = doc(db, "users", ctx.userDocId, "debts", debtId);
      const debtSnap = await getDoc(debtRef);
      if (debtSnap.exists()) {
        const debtData = debtSnap.data() as any;
        const principal = beforePay.principalAmount !== undefined ? Number(beforePay.principalAmount) : Number(beforePay.amount) || 0;
        const revertedRemaining = Math.min(Number(debtData.amount) || 0, (Number(debtData.remainingAmount) || 0) + principal);
        await setDoc(
          debtRef,
          cleanObjectForServerFirestore({
            ...debtData,
            remainingAmount: revertedRemaining,
            status: revertedRemaining > 0 ? "active" : "paid",
          })
        );
      }

      if (beforePay.transactionId && isSafeDocId(beforePay.transactionId)) {
        await deleteDoc(doc(db, "users", ctx.userDocId, "transactions", beforePay.transactionId)).catch(() => {});
      }

      await deleteDoc(payRef);

      logAIAudit(ctx, {
        action: "delete",
        resource: "debt_payments",
        resourceId: paymentId,
        method: "DELETE",
        endpoint: `/api/external/debts/${debtId}/payments/${paymentId}`,
        summary: `ลบประวัติชำระหนี้ ฿${Number(beforePay.amount || 0).toLocaleString()} และคืนยอดคงเหลือ`,
        beforeData: beforePay,
      });

      res.json({ success: true, deletedId: paymentId });
    } catch (err: any) {
      console.error("[External AI Debt Payment DELETE] Error:", err);
      res.status(500).json({ success: false, error: "Failed to delete debt payment." });
    }
  }
);

// Goals: CREATE / UPDATE / DELETE
app.post(
  "/api/external/goals",
  authenticateExternalAIToken,
  requirePermission("write_goals"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const body = req.body || {};
      const month = isValidMonthStr(body.month) ? body.month : getBangkokParts(new Date()).dateStr.slice(0, 7);
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount < 0 || amount > 1000000000) {
        return res.status(400).json({ success: false, error: "Invalid 'amount'." });
      }
      const goalId = `goal-${month}`;
      const db = getServerDb();
      const ref = doc(db, "users", ctx.userDocId, "monthly_goals", goalId);
      const existing = await getDoc(ref);
      const beforeData = existing.exists() ? (existing.data() as any) : null;

      const goalObj = {
        id: goalId,
        month,
        amount,
        createdAt: beforeData?.createdAt || new Date().toISOString(),
      };
      await setDoc(ref, goalObj);

      logAIAudit(ctx, {
        action: beforeData ? "update" : "create",
        resource: "goals",
        resourceId: goalId,
        method: "POST",
        endpoint: "/api/external/goals",
        summary: `${beforeData ? "แก้ไข" : "ตั้ง"}เป้าหมายการออมเดือน ${month} เป็น ฿${amount.toLocaleString()}`,
        beforeData,
        afterData: goalObj,
      });

      res.status(beforeData ? 200 : 201).json({ success: true, data: goalObj });
    } catch (err: any) {
      console.error("[External AI Goals POST] Error:", err);
      res.status(500).json({ success: false, error: "Failed to save goal." });
    }
  }
);

app.put(
  "/api/external/goals/:goalId",
  authenticateExternalAIToken,
  requirePermission("write_goals"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const goalId = req.params.goalId;
      if (!isSafeDocId(goalId)) return res.status(400).json({ success: false, error: "Invalid goalId." });
      const amount = Number(req.body?.amount);
      if (!Number.isFinite(amount) || amount < 0) return res.status(400).json({ success: false, error: "Invalid 'amount'." });

      const db = getServerDb();
      const ref = doc(db, "users", ctx.userDocId, "monthly_goals", goalId);
      const snap = await getDoc(ref);
      if (!snap.exists()) return res.status(404).json({ success: false, error: "Goal not found." });
      const beforeData = snap.data() as any;
      const updated = { ...beforeData, amount };
      await setDoc(ref, updated);

      logAIAudit(ctx, {
        action: "update",
        resource: "goals",
        resourceId: goalId,
        method: "PUT",
        endpoint: `/api/external/goals/${goalId}`,
        summary: `แก้ไขเป้าหมายการออม ${goalId} เป็น ฿${amount.toLocaleString()}`,
        beforeData,
        afterData: updated,
      });
      res.json({ success: true, data: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: "Failed to update goal." });
    }
  }
);

app.delete(
  "/api/external/goals/:goalId",
  authenticateExternalAIToken,
  requirePermission("write_goals"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const goalId = req.params.goalId;
      if (!isSafeDocId(goalId)) return res.status(400).json({ success: false, error: "Invalid goalId." });
      const db = getServerDb();
      const ref = doc(db, "users", ctx.userDocId, "monthly_goals", goalId);
      const snap = await getDoc(ref);
      if (!snap.exists()) return res.status(404).json({ success: false, error: "Goal not found." });
      const beforeData = snap.data() as any;
      await deleteDoc(ref);

      logAIAudit(ctx, {
        action: "delete",
        resource: "goals",
        resourceId: goalId,
        method: "DELETE",
        endpoint: `/api/external/goals/${goalId}`,
        summary: `ลบเป้าหมายการออม ${goalId}`,
        beforeData,
      });
      res.json({ success: true, deletedId: goalId });
    } catch (err: any) {
      res.status(500).json({ success: false, error: "Failed to delete goal." });
    }
  }
);

// Services (utility | vehicle | ac): CREATE / UPDATE / DELETE
const SERVICE_COLLECTION_MAP: Record<string, string> = {
  utility: "utility_bills",
  vehicle: "vehicles",
  ac: "ac_services",
};

app.post(
  "/api/external/services/:serviceType",
  authenticateExternalAIToken,
  requirePermission("write_services"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const collectionName = SERVICE_COLLECTION_MAP[req.params.serviceType];
      if (!collectionName) return res.status(400).json({ success: false, error: "Invalid serviceType (use utility, vehicle, or ac)." });

      const body = req.body || {};
      const itemId = `${req.params.serviceType}-ai-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
      const newObj = cleanObjectForServerFirestore({
        ...body,
        id: itemId,
        createdAt: new Date().toISOString(),
      });
      // Strip forbidden fields if accidentally passed
      delete (newObj as any).password;
      delete (newObj as any).pin;

      const db = getServerDb();
      await setDoc(doc(db, "users", ctx.userDocId, collectionName, itemId), newObj);

      logAIAudit(ctx, {
        action: "create",
        resource: `services/${req.params.serviceType}`,
        resourceId: itemId,
        method: "POST",
        endpoint: `/api/external/services/${req.params.serviceType}`,
        summary: `เพิ่มข้อมูล${req.params.serviceType === "utility" ? "บิลน้ำ/ไฟ" : req.params.serviceType === "vehicle" ? "รถ" : "แอร์"}`,
        afterData: newObj,
      });

      res.status(201).json({ success: true, data: newObj });
    } catch (err: any) {
      res.status(500).json({ success: false, error: "Failed to create service record." });
    }
  }
);

app.put(
  "/api/external/services/:serviceType/:id",
  authenticateExternalAIToken,
  requirePermission("write_services"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const collectionName = SERVICE_COLLECTION_MAP[req.params.serviceType];
      const itemId = req.params.id;
      if (!collectionName || !isSafeDocId(itemId)) return res.status(400).json({ success: false, error: "Invalid serviceType or id." });

      const db = getServerDb();
      const ref = doc(db, "users", ctx.userDocId, collectionName, itemId);
      const snap = await getDoc(ref);
      if (!snap.exists()) return res.status(404).json({ success: false, error: "Record not found." });

      const beforeData = snap.data() as any;
      const updated = cleanObjectForServerFirestore({
        ...beforeData,
        ...(req.body || {}),
        id: itemId,
      });
      delete (updated as any).password;
      delete (updated as any).pin;

      await setDoc(ref, updated);

      logAIAudit(ctx, {
        action: "update",
        resource: `services/${req.params.serviceType}`,
        resourceId: itemId,
        method: "PUT",
        endpoint: `/api/external/services/${req.params.serviceType}/${itemId}`,
        summary: `แก้ไขข้อมูล${req.params.serviceType === "utility" ? "บิลน้ำ/ไฟ" : req.params.serviceType === "vehicle" ? "รถ" : "แอร์"} (${itemId})`,
        beforeData,
        afterData: updated,
      });

      res.json({ success: true, data: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: "Failed to update service record." });
    }
  }
);

app.delete(
  "/api/external/services/:serviceType/:id",
  authenticateExternalAIToken,
  requirePermission("write_services"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const collectionName = SERVICE_COLLECTION_MAP[req.params.serviceType];
      const itemId = req.params.id;
      if (!collectionName || !isSafeDocId(itemId)) return res.status(400).json({ success: false, error: "Invalid serviceType or id." });

      const db = getServerDb();
      const ref = doc(db, "users", ctx.userDocId, collectionName, itemId);
      const snap = await getDoc(ref);
      if (!snap.exists()) return res.status(404).json({ success: false, error: "Record not found." });

      const beforeData = snap.data() as any;
      await deleteDoc(ref);

      logAIAudit(ctx, {
        action: "delete",
        resource: `services/${req.params.serviceType}`,
        resourceId: itemId,
        method: "DELETE",
        endpoint: `/api/external/services/${req.params.serviceType}/${itemId}`,
        summary: `ลบข้อมูล${req.params.serviceType === "utility" ? "บิลน้ำ/ไฟ" : req.params.serviceType === "vehicle" ? "รถ" : "แอร์"} (${itemId})`,
        beforeData,
      });

      res.json({ success: true, deletedId: itemId });
    } catch (err: any) {
      res.status(500).json({ success: false, error: "Failed to delete service record." });
    }
  }
);

// Salary (daily logs & adjustments only; never credentials/settings)
app.post(
  "/api/external/salary/adjustments",
  authenticateExternalAIToken,
  requirePermission("write_salary"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const body = req.body || {};
      const monthKey = isSafeDocId(body.monthKey) ? body.monthKey : getBangkokParts(new Date()).dateStr.slice(0, 7);
      const kind = body.kind === "deduction" ? "deductions" : "earnings";
      const label = sanitizeString(body.label || body.title, 120);
      const amount = Number(body.amount);
      if (!label || !Number.isFinite(amount) || amount < 0) {
        return res.status(400).json({ success: false, error: "Valid 'label' and 'amount' are required." });
      }

      const db = getServerDb();
      const ref = doc(db, "users", ctx.userDocId, "salary_custom_adjustments", monthKey);
      const snap = await getDoc(ref);
      const beforeData = snap.exists() ? (snap.data() as any) : { earnings: [], deductions: [] };

      const adjId = `adj-ai-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
      const newItem = { id: adjId, label, amount, note: sanitizeString(body.note, 200) || undefined, createdByAI: true, sourceAiName: ctx.tokenName };
      const updated = {
        ...beforeData,
        [kind]: [...(Array.isArray(beforeData[kind]) ? beforeData[kind] : []), newItem],
        updatedAt: new Date().toISOString(),
      };
      await setDoc(ref, cleanObjectForServerFirestore(updated));

      logAIAudit(ctx, {
        action: "create",
        resource: "salary_adjustments",
        resourceId: adjId,
        method: "POST",
        endpoint: "/api/external/salary/adjustments",
        summary: `เพิ่มรายการ${kind === "earnings" ? "รายรับเพิ่ม" : "หักเงินเดือน"} "${label}" ฿${amount.toLocaleString()}`,
        afterData: newItem,
      });

      res.status(201).json({ success: true, data: { monthKey, item: newItem } });
    } catch (err: any) {
      res.status(500).json({ success: false, error: "Failed to save salary adjustment." });
    }
  }
);

app.delete(
  "/api/external/salary/adjustments/:monthKey/:adjId",
  authenticateExternalAIToken,
  requirePermission("write_salary"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const { monthKey, adjId } = req.params;
      if (!isSafeDocId(monthKey) || !isSafeDocId(adjId)) return res.status(400).json({ success: false, error: "Invalid ID." });

      const db = getServerDb();
      const ref = doc(db, "users", ctx.userDocId, "salary_custom_adjustments", monthKey);
      const snap = await getDoc(ref);
      if (!snap.exists()) return res.status(404).json({ success: false, error: "Not found." });

      const beforeData = snap.data() as any;
      const earnings = (beforeData.earnings || []).filter((i: any) => i.id !== adjId);
      const deductions = (beforeData.deductions || []).filter((i: any) => i.id !== adjId);
      await setDoc(ref, { ...beforeData, earnings, deductions, updatedAt: new Date().toISOString() });

      logAIAudit(ctx, {
        action: "delete",
        resource: "salary_adjustments",
        resourceId: adjId,
        method: "DELETE",
        endpoint: `/api/external/salary/adjustments/${monthKey}/${adjId}`,
        summary: `ลบรายการปรับปรุงเงินเดือน ${adjId} (${monthKey})`,
        beforeData: { monthKey, adjId },
      });

      res.json({ success: true, deletedId: adjId });
    } catch (err: any) {
      res.status(500).json({ success: false, error: "Failed to delete salary adjustment." });
    }
  }
);

app.post(
  "/api/external/salary/daily-logs",
  authenticateExternalAIToken,
  requirePermission("write_salary"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const body = req.body || {};
      const periodKey = isSafeDocId(body.periodKey) ? body.periodKey : getBangkokParts(new Date()).dateStr.slice(0, 7);
      if (!Array.isArray(body.logs)) {
        return res.status(400).json({ success: false, error: "'logs' must be an array." });
      }
      const db = getServerDb();
      const ref = doc(db, "users", ctx.userDocId, "salary_daily_logs", periodKey);
      const snap = await getDoc(ref);
      const beforeData = snap.exists() ? (snap.data() as any) : null;
      const updated = {
        logs: body.logs.slice(0, 62),
        updatedAt: new Date().toISOString(),
        updatedByAiName: ctx.tokenName,
      };
      await setDoc(ref, updated);

      logAIAudit(ctx, {
        action: beforeData ? "update" : "create",
        resource: "salary_daily_logs",
        resourceId: periodKey,
        method: "POST",
        endpoint: "/api/external/salary/daily-logs",
        summary: `บันทึกตารางการทำงาน/OT งวด ${periodKey} (${updated.logs.length} วัน)`,
        beforeData,
        afterData: updated,
      });

      res.json({ success: true, data: { periodKey, ...updated } });
    } catch (err: any) {
      res.status(500).json({ success: false, error: "Failed to save daily logs." });
    }
  }
);

// =========================================================================
// Isolated AI Sandbox Endpoints (NEVER touch primary transactions/wallets/debts)
// =========================================================================
app.get(
  "/api/external/sandbox",
  authenticateExternalAIToken,
  requirePermission("use_sandbox"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const db = getServerDb();
      const snap = await getDocs(collection(db, "users", ctx.userDocId, "ai_sandbox_transactions"));
      const items: any[] = [];
      snap.forEach((d) => items.push(d.data()));
      items.sort((a, b) => (b.createdAt || "").localeCompare(a.createdAt || ""));
      res.json({ success: true, sandbox: true, count: items.length, data: items });
    } catch (err: any) {
      res.status(500).json({ success: false, error: "Failed to read sandbox." });
    }
  }
);

app.post(
  "/api/external/sandbox/transactions",
  authenticateExternalAIToken,
  requirePermission("use_sandbox"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const body = req.body || {};
      const type = VALID_AI_TX_TYPES.has(body.type) ? body.type : "expense";
      const amount = Number(body.amount);
      if (!Number.isFinite(amount) || amount <= 0) {
        return res.status(400).json({ success: false, error: "Invalid 'amount'." });
      }
      const bkk = getBangkokParts(new Date());
      const id = `sbx-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
      const docObj = cleanObjectForServerFirestore({
        id,
        type,
        amount,
        category: sanitizeString(body.category, 100) || "ทดสอบ",
        merchantName: sanitizeString(body.merchantName, 200) || "รายการทดสอบ",
        date: isValidDateStr(body.date) ? body.date : bkk.dateStr,
        time: isValidTimeStr(body.time) ? body.time : `${String(bkk.hour).padStart(2, "0")}:${String(bkk.minute).padStart(2, "0")}`,
        note: sanitizeString(body.note, 500) || undefined,
        walletLabel: sanitizeString(body.walletLabel, 80) || "กระเป๋าทดสอบ",
        sourceAiName: ctx.tokenName,
        sourceAiTokenId: ctx.tokenId,
        createdAt: new Date().toISOString(),
      });
      const db = getServerDb();
      await setDoc(doc(db, "users", ctx.userDocId, "ai_sandbox_transactions", id), docObj);

      logAIAudit(ctx, {
        action: "sandbox",
        resource: "sandbox",
        resourceId: id,
        method: "POST",
        endpoint: "/api/external/sandbox/transactions",
        summary: `[ทดสอบ] สร้างรายการ "${docObj.merchantName}" ฿${amount.toLocaleString()} (ไม่กระทบข้อมูลหลัก)`,
        isSandbox: true,
        afterData: docObj,
      });

      res.status(201).json({ success: true, sandbox: true, data: docObj });
    } catch (err: any) {
      res.status(500).json({ success: false, error: "Failed to create sandbox item." });
    }
  }
);

app.put(
  "/api/external/sandbox/transactions/:id",
  authenticateExternalAIToken,
  requirePermission("use_sandbox"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const id = req.params.id;
      if (!isSafeDocId(id)) return res.status(400).json({ success: false, error: "Invalid ID." });
      const db = getServerDb();
      const ref = doc(db, "users", ctx.userDocId, "ai_sandbox_transactions", id);
      const snap = await getDoc(ref);
      if (!snap.exists()) return res.status(404).json({ success: false, error: "Sandbox item not found." });

      const beforeData = snap.data() as any;
      const body = req.body || {};
      const updated = cleanObjectForServerFirestore({
        ...beforeData,
        type: VALID_AI_TX_TYPES.has(body.type) ? body.type : beforeData.type,
        amount: body.amount !== undefined && Number.isFinite(Number(body.amount)) && Number(body.amount) > 0 ? Number(body.amount) : beforeData.amount,
        category: body.category !== undefined ? sanitizeString(body.category, 100) || beforeData.category : beforeData.category,
        merchantName: body.merchantName !== undefined ? sanitizeString(body.merchantName, 200) || beforeData.merchantName : beforeData.merchantName,
        note: body.note !== undefined ? sanitizeString(body.note, 500) || undefined : beforeData.note,
        date: isValidDateStr(body.date) ? body.date : beforeData.date,
        updatedAt: new Date().toISOString(),
      });
      await setDoc(ref, updated);

      logAIAudit(ctx, {
        action: "sandbox",
        resource: "sandbox",
        resourceId: id,
        method: "PUT",
        endpoint: `/api/external/sandbox/transactions/${id}`,
        summary: `[ทดสอบ] แก้ไขรายการ "${updated.merchantName}"`,
        isSandbox: true,
        beforeData,
        afterData: updated,
      });

      res.json({ success: true, sandbox: true, data: updated });
    } catch (err: any) {
      res.status(500).json({ success: false, error: "Failed to update sandbox item." });
    }
  }
);

app.delete(
  "/api/external/sandbox/transactions/:id",
  authenticateExternalAIToken,
  requirePermission("use_sandbox"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const id = req.params.id;
      if (!isSafeDocId(id)) return res.status(400).json({ success: false, error: "Invalid ID." });
      const db = getServerDb();
      const ref = doc(db, "users", ctx.userDocId, "ai_sandbox_transactions", id);
      const snap = await getDoc(ref);
      if (!snap.exists()) return res.status(404).json({ success: false, error: "Sandbox item not found." });
      const beforeData = snap.data() as any;
      await deleteDoc(ref);

      logAIAudit(ctx, {
        action: "sandbox",
        resource: "sandbox",
        resourceId: id,
        method: "DELETE",
        endpoint: `/api/external/sandbox/transactions/${id}`,
        summary: `[ทดสอบ] ลบรายการ "${beforeData.merchantName || id}"`,
        isSandbox: true,
        beforeData,
      });

      res.json({ success: true, sandbox: true, deletedId: id });
    } catch (err: any) {
      res.status(500).json({ success: false, error: "Failed to delete sandbox item." });
    }
  }
);

app.delete(
  "/api/external/sandbox/reset",
  authenticateExternalAIToken,
  requirePermission("use_sandbox"),
  async (req: AuthenticatedRequest, res) => {
    try {
      const ctx = req.aiContext!;
      const db = getServerDb();
      const snap = await getDocs(collection(db, "users", ctx.userDocId, "ai_sandbox_transactions"));
      await Promise.all(snap.docs.map((d) => deleteDoc(d.ref)));

      logAIAudit(ctx, {
        action: "sandbox",
        resource: "sandbox",
        method: "DELETE",
        endpoint: "/api/external/sandbox/reset",
        summary: `[ทดสอบ] ล้างรายการทดสอบทั้งหมด (${snap.size} รายการ)`,
        isSandbox: true,
      });

      res.json({ success: true, sandbox: true, cleared: snap.size });
    } catch (err: any) {
      res.status(500).json({ success: false, error: "Failed to reset sandbox." });
    }
  }
);

// =========================================================================
// PIN-Protected Token Vault (AES-256-GCM encrypted with user PIN + optional TOKEN_VAULT_SECRET)
// Allows the owner to re-view saved tokens strictly after PIN verification.
// =========================================================================
function deriveVaultKeyWithPepper(pin: string, salt: Buffer, pepper: string): Buffer {
  return crypto.scryptSync(`${pin}:${pepper}`, salt, 32);
}

function deriveVaultKey(pin: string, salt: Buffer): Buffer {
  const pepper = process.env.TOKEN_VAULT_SECRET || "";
  return deriveVaultKeyWithPepper(pin, salt, pepper);
}

function encryptTokenWithPin(rawToken: string, pin: string) {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = deriveVaultKey(pin, salt);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(rawToken, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return {
    tokenEncrypted: encrypted.toString("base64"),
    tokenEncSalt: salt.toString("base64"),
    tokenEncIv: iv.toString("base64"),
    tokenEncTag: tag.toString("base64"),
    hasEncryptedVault: true,
  };
}

function tryDecryptWithPepper(
  data: { tokenEncrypted?: string; tokenEncSalt?: string; tokenEncIv?: string; tokenEncTag?: string },
  pin: string,
  pepper: string
): string | null {
  try {
    const salt = Buffer.from(data.tokenEncSalt || "", "base64");
    const iv = Buffer.from(data.tokenEncIv || "", "base64");
    const tag = Buffer.from(data.tokenEncTag || "", "base64");
    const ciphertext = Buffer.from(data.tokenEncrypted || "", "base64");
    if (salt.length < 8 || iv.length !== 12 || tag.length !== 16 || ciphertext.length === 0) {
      return null;
    }
    const key = deriveVaultKeyWithPepper(pin, salt, pepper);
    const decipher = crypto.createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAuthTag(tag);
    const decrypted = Buffer.concat([decipher.update(ciphertext), decipher.final()]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}

function decryptTokenWithPin(
  data: { tokenEncrypted?: string; tokenEncSalt?: string; tokenEncIv?: string; tokenEncTag?: string },
  pin: string
): { rawToken: string; usedLegacyPepper: boolean } | null {
  const currentPepper = process.env.TOKEN_VAULT_SECRET || "";
  const primary = tryDecryptWithPepper(data, pin, currentPepper);
  if (primary !== null) {
    return { rawToken: primary, usedLegacyPepper: false };
  }
  if (currentPepper !== "") {
    const legacy = tryDecryptWithPepper(data, pin, "");
    if (legacy !== null) {
      return { rawToken: legacy, usedLegacyPepper: true };
    }
  }
  return null;
}

function maskTokenServer(rawToken: string): string {
  if (rawToken.length <= 14) return rawToken;
  return `${rawToken.slice(0, 10)}...${rawToken.slice(-6)}`;
}

async function verifyUserPin(userDocId: string, suppliedPin: string): Promise<{ ok: boolean; error?: string }> {
  if (!isSafeDocId(userDocId)) return { ok: false, error: "ชื่อผู้ใช้ไม่ถูกต้อง" };
  const pinStr = typeof suppliedPin === "string" ? suppliedPin.trim() : "";
  if (!pinStr) return { ok: false, error: "กรุณากรอกรหัส PIN" };

  const db = getServerDb();
  const userSnap = await getDoc(doc(db, "users", userDocId));
  if (!userSnap.exists()) return { ok: false, error: "ไม่พบบัญชีผู้ใช้" };
  const storedPin = String((userSnap.data() as any).pin || "");
  if (!storedPin) return { ok: false, error: "บัญชีนี้ยังไม่ได้ตั้งค่ารหัส PIN" };

  if (!safeHashEqual(sha256Hex(storedPin), sha256Hex(pinStr))) {
    return { ok: false, error: "รหัส PIN ไม่ถูกต้อง" };
  }
  return { ok: true };
}

const pinVaultFailures = new Map<string, number[]>();
function isPinVaultRateLimited(ip: string): boolean {
  const now = Date.now();
  const recent = (pinVaultFailures.get(ip) || []).filter((ts) => now - ts < TOKEN_LOGIN_WINDOW_MS);
  if (recent.length > 0) pinVaultFailures.set(ip, recent);
  else pinVaultFailures.delete(ip);
  return recent.length >= 15;
}
function recordPinVaultFailure(ip: string): void {
  const now = Date.now();
  const recent = (pinVaultFailures.get(ip) || []).filter((ts) => now - ts < TOKEN_LOGIN_WINDOW_MS);
  recent.push(now);
  pinVaultFailures.set(ip, recent);
}

app.post("/api/ai-tokens/create", async (req: express.Request, res: express.Response) => {
  const ip = getClientIp(req);
  if (isPinVaultRateLimited(ip)) {
    return res.status(429).json({ success: false, error: "กรอก PIN ผิดพลาดหลายครั้ง กรุณารอสักครู่แล้วลองใหม่" });
  }
  try {
    const body = req.body || {};
    const userDocId = sanitizeString(body.userDocId, 80).toLowerCase();
    const name = sanitizeString(body.name, 80);
    const description = sanitizeString(body.description, 300);
    const expiresAt = isValidDateStr(body.expiresAt) ? body.expiresAt : "";
    const permissions = Array.isArray(body.permissions)
      ? body.permissions.filter((p: unknown): p is string => typeof p === "string")
      : [];
    const pin = typeof body.pin === "string" ? body.pin.trim() : "";

    if (!name || permissions.length === 0) {
      return res.status(400).json({ success: false, error: "กรุณาระบุชื่อ AI และสิทธิ์อย่างน้อย 1 รายการ" });
    }

    const pinCheck = await verifyUserPin(userDocId, pin);
    if (!pinCheck.ok) {
      recordPinVaultFailure(ip);
      return res.status(401).json({ success: false, error: pinCheck.error });
    }
    pinVaultFailures.delete(ip);

    const rawToken = `fai_${crypto.randomBytes(32).toString("hex")}`;
    const tokenHash = sha256Hex(rawToken);
    const tokenPrefix = maskTokenServer(rawToken);
    const tokenId = `ait-${Date.now()}-${crypto.randomBytes(3).toString("hex")}`;
    const createdAt = new Date().toISOString();
    const vault = encryptTokenWithPin(rawToken, pin);

    const fullDoc = {
      id: tokenId,
      name,
      description,
      tokenPrefix,
      tokenHash,
      ...vault,
      permissions,
      isActive: true,
      expiresAt,
      usageCount: 0,
      createdAt,
    };

    const db = getServerDb();
    await Promise.all([
      setDoc(doc(db, "users", userDocId, "ai_tokens", tokenId), fullDoc),
      setDoc(doc(db, "ai_token_index", tokenHash), {
        tokenHash,
        userDocId,
        tokenId,
        isActive: true,
        createdAt,
      }),
    ]);

    return res.status(201).json({
      success: true,
      data: {
        rawToken,
        token: {
          id: tokenId,
          name,
          description: description || undefined,
          tokenPrefix,
          tokenHash,
          hasEncryptedVault: true,
          permissions,
          isActive: true,
          expiresAt: expiresAt || undefined,
          usageCount: 0,
          createdAt,
        },
      },
    });
  } catch (err: any) {
    console.error("[AI Token Create] Error:", err);
    return res.status(500).json({ success: false, error: "ไม่สามารถสร้าง Token ได้ในขณะนี้" });
  }
});

app.post("/api/ai-tokens/reveal", async (req: express.Request, res: express.Response) => {
  const ip = getClientIp(req);
  if (isPinVaultRateLimited(ip)) {
    return res.status(429).json({ success: false, error: "กรอก PIN ผิดพลาดหลายครั้ง กรุณารอสักครู่แล้วลองใหม่" });
  }
  try {
    const body = req.body || {};
    const userDocId = sanitizeString(body.userDocId, 80).toLowerCase();
    const tokenId = sanitizeString(body.tokenId, 128);
    const pin = typeof body.pin === "string" ? body.pin.trim() : "";
    const legacyPin = typeof body.legacyPin === "string" ? body.legacyPin.trim() : "";

    if (!isSafeDocId(userDocId) || !isSafeDocId(tokenId)) {
      return res.status(400).json({ success: false, error: "ข้อมูลไม่ถูกต้อง" });
    }

    const pinCheck = await verifyUserPin(userDocId, pin);
    if (!pinCheck.ok) {
      recordPinVaultFailure(ip);
      return res.status(401).json({ success: false, error: pinCheck.error });
    }
    pinVaultFailures.delete(ip);

    const db = getServerDb();
    const tokenRef = doc(db, "users", userDocId, "ai_tokens", tokenId);
    const tokenSnap = await getDoc(tokenRef);
    if (!tokenSnap.exists()) {
      return res.status(404).json({ success: false, error: "ไม่พบ Token นี้ในระบบ" });
    }
    const tokenData = tokenSnap.data() as any;
    if (!tokenData.hasEncryptedVault || !tokenData.tokenEncrypted) {
      return res.status(409).json({
        success: false,
        error: "Token นี้สร้างก่อนเปิดระบบเก็บรหัสแบบเข้ารหัส ไม่สามารถเปิดดูซ้ำได้ กรุณากดสร้าง Token ใหม่",
      });
    }

    let decrypted = decryptTokenWithPin(tokenData, pin);
    let shouldReencrypt = Boolean(decrypted?.usedLegacyPepper);

    // Optional recovery: if the user changed their PIN earlier and supplies the old PIN used during creation
    if (!decrypted && legacyPin && legacyPin !== pin) {
      const recovered = decryptTokenWithPin(tokenData, legacyPin);
      if (recovered) {
        decrypted = recovered;
        shouldReencrypt = true;
      }
    }

    if (!decrypted) {
      console.warn("[AI Token Reveal] Vault auth tag mismatch for token:", tokenId);
      return res.status(409).json({
        success: false,
        code: "VAULT_KEY_MISMATCH",
        error:
          "ไม่สามารถถอดรหัส Token นี้ได้ (อาจเกิดจากเคยเปลี่ยนรหัส PIN หลังสร้าง Token หรือสร้างจากอีกเซิร์ฟเวอร์หนึ่ง) — ลองกรอก PIN เดิมตอนสร้าง Token หรือกดสร้าง Token ใหม่",
      });
    }

    // Automatically verify hash consistency and migrate vault to current PIN/key when needed
    if (tokenData.tokenHash && !safeHashEqual(tokenData.tokenHash, sha256Hex(decrypted.rawToken))) {
      return res.status(409).json({
        success: false,
        code: "VAULT_CORRUPTED",
        error: "ข้อมูลเข้ารหัสของ Token ไม่สอดคล้องกัน กรุณากดสร้าง Token ใหม่",
      });
    }

    if (shouldReencrypt) {
      const migratedVault = encryptTokenWithPin(decrypted.rawToken, pin);
      updateDoc(tokenRef, migratedVault).catch(() => {});
    }

    return res.json({
      success: true,
      data: {
        rawToken: decrypted.rawToken,
        tokenName: tokenData.name,
        tokenPrefix: tokenData.tokenPrefix,
        migrated: shouldReencrypt,
      },
    });
  } catch (err: any) {
    console.warn("[AI Token Reveal] Unexpected failure:", err?.message || "unknown");
    return res.status(500).json({
      success: false,
      error: "ไม่สามารถเปิดดู Token ได้ในขณะนี้ กรุณาลองใหม่อีกครั้ง",
    });
  }
});

// Change account PIN and re-encrypt all AI token vaults so previously saved tokens remain viewable
app.post("/api/ai-tokens/change-pin", async (req: express.Request, res: express.Response) => {
  const ip = getClientIp(req);
  if (isPinVaultRateLimited(ip)) {
    return res.status(429).json({ success: false, error: "กรอก PIN ผิดพลาดหลายครั้ง กรุณารอสักครู่แล้วลองใหม่" });
  }
  try {
    const body = req.body || {};
    const userDocId = sanitizeString(body.userDocId, 80).toLowerCase();
    const currentPin = typeof body.currentPin === "string" ? body.currentPin.trim() : "";
    const newPin = typeof body.newPin === "string" ? body.newPin.trim() : "";

    if (!isSafeDocId(userDocId)) {
      return res.status(400).json({ success: false, error: "ชื่อผู้ใช้ไม่ถูกต้อง" });
    }
    if (!/^\d{5,6}$/.test(newPin)) {
      return res.status(400).json({ success: false, error: "รหัส PIN ใหม่ต้องเป็นตัวเลข 5-6 หลัก" });
    }

    const db = getServerDb();
    const userRef = doc(db, "users", userDocId);
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      return res.status(404).json({ success: false, error: "ไม่พบบัญชีผู้ใช้" });
    }

    const storedPin = String((userSnap.data() as any).pin || "");
    if (storedPin) {
      if (!currentPin) {
        return res.status(400).json({ success: false, error: "กรุณากรอกรหัส PIN เดิมเพื่อยืนยันก่อนเปลี่ยน" });
      }
      if (!safeHashEqual(sha256Hex(storedPin), sha256Hex(currentPin))) {
        recordPinVaultFailure(ip);
        return res.status(401).json({ success: false, error: "รหัส PIN เดิมไม่ถูกต้อง" });
      }
    }
    pinVaultFailures.delete(ip);

    // Update account PIN
    await updateDoc(userRef, { pin: newPin });

    // Re-encrypt all AI tokens whose vault unlocks with the old PIN
    let reencryptedCount = 0;
    let skippedCount = 0;
    if (storedPin) {
      const tokensSnap = await getDocs(collection(db, "users", userDocId, "ai_tokens"));
      const updates: Promise<any>[] = [];
      tokensSnap.forEach((d) => {
        const data = d.data() as any;
        if (!data?.hasEncryptedVault || !data?.tokenEncrypted) return;
        const decrypted = decryptTokenWithPin(data, storedPin);
        if (decrypted) {
          const nextVault = encryptTokenWithPin(decrypted.rawToken, newPin);
          updates.push(updateDoc(doc(db, "users", userDocId, "ai_tokens", d.id), nextVault));
          reencryptedCount += 1;
        } else {
          skippedCount += 1;
        }
      });
      if (updates.length > 0) {
        await Promise.all(updates);
      }
    }

    return res.json({
      success: true,
      data: {
        reencryptedCount,
        skippedCount,
      },
    });
  } catch (err: any) {
    console.warn("[AI Token Change PIN] Failure:", err?.message || "unknown");
    return res.status(500).json({ success: false, error: "ไม่สามารถเปลี่ยนรหัส PIN ได้ในขณะนี้" });
  }
});

// Scheduler manager
let lastRunDayStr = "";

async function checkAndRunScheduler() {
  const parts = getBangkokParts(new Date());
  
  // Trigger daily at 8:00 AM (minute === 0)
  if (parts.hour === 8 && parts.minute === 0 && lastRunDayStr !== parts.dateStr) {
    lastRunDayStr = parts.dateStr;
    console.log(`[Scheduler] Triggering 8:00 AM LINE summary task for today: ${parts.dateStr}`);
    try {
      await runLineSummaryTask(new Date());
    } catch (err) {
      console.error("[Scheduler] Failed to run LINE summary task:", err);
    }
  }
}

function startBackgroundScheduler() {
  console.log("[Scheduler] Background scheduler initialized to check every 30 seconds...");
  setInterval(checkAndRunScheduler, 30000);
}

// JSON error handler for /api/* routes (prevents malformed JSON or unexpected errors returning HTML 500)
app.use((err: any, req: express.Request, res: express.Response, next: express.NextFunction) => {
  if (!req.path.startsWith("/api/")) {
    return next(err);
  }
  if (res.headersSent) {
    return next(err);
  }
  if (err?.type === "entity.parse.failed" || err instanceof SyntaxError) {
    return res.status(400).json({
      success: false,
      error: "Invalid JSON request body.",
    });
  }
  console.error("[API Error]", req.method, req.path, err?.message || err);
  return res.status(typeof err?.status === "number" ? err.status : 500).json({
    success: false,
    error: "Internal server error while processing API request.",
  });
});

// Configure Vite or Static serving
async function setupServer() {
  if (process.env.NODE_ENV !== "production") {
    const viteModName = "vite";
    const { createServer: createViteServer } = await import(viteModName);
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.join(process.cwd(), "dist");
    app.use(express.static(distPath));
    app.get("*", (req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server running on http://localhost:${PORT}`);
    startBackgroundScheduler();
  });
}

if (!process.env.VERCEL) {
  setupServer();
}

export default app;
