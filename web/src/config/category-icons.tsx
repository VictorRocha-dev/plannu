// Category icons, drawn filled by CategoryMark. The key is stored in categories.icon, so keys never change.
import {
  ArrowLeftRightIcon, FamilyIcon, BanknoteIcon, BookOpenIcon, BriefcaseIcon, BusIcon, CarIcon,
  ChartNoAxesIcon, ClapperboardIcon, CoffeeIcon, CreditCardIcon, DumbbellIcon, FileTextIcon, FuelIcon,
  GamepadIcon, GiftIcon, GraduationCapIcon, HandCoinsIcon, HeartIcon, HeartPulseIcon, HouseIcon, LandmarkIcon,
  LayoutGridIcon, LeafIcon, LockIcon, MonitorPlayIcon, MusicIcon, PartyPopperIcon, PawPrintIcon, PiggyBankIcon,
  PizzaIcon, PlaneIcon, ReceiptTextIcon, ShirtIcon, ShoppingBagIcon, ShoppingCartIcon, SlidersHorizontalIcon,
  SmartphoneIcon, SparklesIcon, StarIcon, StoreIcon, TrendingUpIcon, UsersIcon, UtensilsIcon, WalletIcon,
  WarehouseIcon, WifiIcon, WineIcon, WrenchIcon, ZapIcon,
} from "@/components/icons";
import type { IconType } from "@/components/icons";

export type CategoryIcon = { key: string; label: string; Icon: IconType };

export const CATEGORY_ICONS: CategoryIcon[] = [
  { key: "home", label: "Casa", Icon: HouseIcon },
  { key: "food", label: "Alimentação", Icon: UtensilsIcon },
  { key: "cart", label: "Mercado", Icon: ShoppingCartIcon },
  { key: "pizza", label: "Lanches", Icon: PizzaIcon },
  { key: "coffee", label: "Café", Icon: CoffeeIcon },
  { key: "car", label: "Carro", Icon: CarIcon },
  { key: "transport", label: "Transporte", Icon: BusIcon },
  { key: "fuel", label: "Combustível", Icon: FuelIcon },
  { key: "garage", label: "Garagem", Icon: WarehouseIcon },
  { key: "tools", label: "Manutenção", Icon: WrenchIcon },
  { key: "health", label: "Saúde", Icon: HeartPulseIcon },
  { key: "gym", label: "Academia", Icon: DumbbellIcon },
  { key: "personal_care", label: "Cuidados pessoais", Icon: SparklesIcon },
  { key: "heart", label: "Amor", Icon: HeartIcon },
  { key: "family", label: "Família", Icon: FamilyIcon },
  { key: "group", label: "Grupo", Icon: UsersIcon },
  { key: "pets", label: "Pets", Icon: PawPrintIcon },
  { key: "gifts", label: "Presentes", Icon: GiftIcon },
  { key: "shopping", label: "Compras", Icon: ShoppingBagIcon },
  { key: "store", label: "Loja", Icon: StoreIcon },
  { key: "clothing", label: "Roupas", Icon: ShirtIcon },
  { key: "subscriptions", label: "Assinaturas", Icon: MonitorPlayIcon },
  { key: "phone", label: "Celular", Icon: SmartphoneIcon },
  { key: "internet", label: "Internet", Icon: WifiIcon },
  { key: "energy", label: "Energia", Icon: ZapIcon },
  { key: "education", label: "Educação", Icon: GraduationCapIcon },
  { key: "book", label: "Livros", Icon: BookOpenIcon },
  { key: "work", label: "Trabalho", Icon: BriefcaseIcon },
  { key: "games", label: "Jogos", Icon: GamepadIcon },
  { key: "events", label: "Eventos", Icon: PartyPopperIcon },
  { key: "cinema", label: "Cinema", Icon: ClapperboardIcon },
  { key: "music", label: "Música", Icon: MusicIcon },
  { key: "drinks", label: "Bebidas", Icon: WineIcon },
  { key: "travel", label: "Viagem", Icon: PlaneIcon },
  { key: "money", label: "Dinheiro", Icon: BanknoteIcon },
  { key: "salary", label: "Salário", Icon: WalletIcon },
  { key: "investments", label: "Investimentos", Icon: ChartNoAxesIcon },
  { key: "growth", label: "Rendimentos", Icon: TrendingUpIcon },
  { key: "piggy", label: "Reserva", Icon: PiggyBankIcon },
  { key: "bank", label: "Banco", Icon: LandmarkIcon },
  { key: "loans", label: "Empréstimos", Icon: HandCoinsIcon },
  { key: "debts", label: "Dívidas", Icon: ReceiptTextIcon },
  { key: "taxes", label: "Impostos", Icon: FileTextIcon },
  { key: "lock", label: "Privado", Icon: LockIcon },
  { key: "star", label: "Favorito", Icon: StarIcon },
  { key: "leaf", label: "Natureza", Icon: LeafIcon },
  { key: "card", label: "Cartão", Icon: CreditCardIcon },
  { key: "transfer", label: "Transferência", Icon: ArrowLeftRightIcon },
  { key: "adjust", label: "Ajuste", Icon: SlidersHorizontalIcon },
  { key: "other", label: "Outros", Icon: LayoutGridIcon },
];

const BY_KEY = new Map(CATEGORY_ICONS.map((i) => [i.key, i]));
export const categoryIcon = (key: string | null | undefined): CategoryIcon => BY_KEY.get(key ?? "other") ?? BY_KEY.get("other")!;

/** Colors offered when creating a category (hex without #). */
export const CATEGORY_COLORS = ["ef4444", "f97316", "f59e0b", "eab308", "84cc16", "22c55e", "16a34a", "14b8a6", "0f766e", "06b6d4", "3b82f6", "4f46e5", "8b5cf6", "a855f7", "ec4899", "f43f5e", "78716c", "64748b", "9ca3af", "101e4c"];
