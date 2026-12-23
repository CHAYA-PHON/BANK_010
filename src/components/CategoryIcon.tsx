import {
  Utensils,
  ShoppingBag,
  Car,
  Droplet,
  Tv,
  HeartPulse,
  Home,
  Coins,
  Grid,
  TrendingUp,
  TrendingDown,
  Coffee,
  Zap,
  Wifi,
  Smartphone,
  Gamepad2,
  Briefcase,
  Landmark,
  CreditCard,
  PiggyBank,
  Plane,
  Gift,
  BookOpen,
  Shirt,
  PawPrint,
  Wrench,
  Tag,
  Star,
} from "lucide-react";

interface CategoryIconProps {
  name: string;
  className?: string;
}

export default function CategoryIcon({ name, className = "w-5 h-5" }: CategoryIconProps) {
  switch (name) {
    case "Utensils":
      return <Utensils className={className} />;
    case "Coffee":
      return <Coffee className={className} />;
    case "ShoppingBag":
      return <ShoppingBag className={className} />;
    case "Car":
      return <Car className={className} />;
    case "Droplet":
      return <Droplet className={className} />;
    case "Zap":
      return <Zap className={className} />;
    case "Wifi":
      return <Wifi className={className} />;
    case "Smartphone":
      return <Smartphone className={className} />;
    case "Tv":
      return <Tv className={className} />;
    case "Gamepad2":
      return <Gamepad2 className={className} />;
    case "HeartPulse":
      return <HeartPulse className={className} />;
    case "Home":
      return <Home className={className} />;
    case "Coins":
      return <Coins className={className} />;
    case "Briefcase":
      return <Briefcase className={className} />;
    case "Landmark":
      return <Landmark className={className} />;
    case "CreditCard":
      return <CreditCard className={className} />;
    case "PiggyBank":
      return <PiggyBank className={className} />;
    case "Plane":
      return <Plane className={className} />;
    case "Gift":
      return <Gift className={className} />;
    case "BookOpen":
      return <BookOpen className={className} />;
    case "Shirt":
      return <Shirt className={className} />;
    case "PawPrint":
      return <PawPrint className={className} />;
    case "Wrench":
      return <Wrench className={className} />;
    case "Tag":
      return <Tag className={className} />;
    case "Star":
      return <Star className={className} />;
    case "TrendingUp":
      return <TrendingUp className={className} />;
    case "TrendingDown":
      return <TrendingDown className={className} />;
    default:
      return <Grid className={className} />;
  }
}
