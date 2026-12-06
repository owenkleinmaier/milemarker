import {
  ArrowDown,
  ArrowUp,
  Calendar,
  ChevronDown,
  createElement,
  Download,
  Ellipsis,
  FolderOpen,
  type IconNode,
  List,
  Map as MapIcon,
  Plus,
  Route,
  Sparkles,
  Trash2,
  Upload,
  Wallet,
  X,
} from "lucide";

const make =
  (node: IconNode) =>
  (size = 15): SVGElement =>
    createElement(node, {
      width: size,
      height: size,
      "stroke-width": 1.75,
      "aria-hidden": "true",
      class: "icon",
    });

export const icon = {
  up: make(ArrowUp),
  down: make(ArrowDown),
  calendar: make(Calendar),
  chevron: make(ChevronDown),
  more: make(Ellipsis),
  export: make(Download),
  trips: make(FolderOpen),
  days: make(List),
  map: make(MapIcon),
  new: make(Plus),
  route: make(Route),
  ai: make(Sparkles),
  trash: make(Trash2),
  import: make(Upload),
  budget: make(Wallet),
  close: make(X),
};
