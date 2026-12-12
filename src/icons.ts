import { createIcons, MousePointer2, Bot, Type, StickyNote, PenLine, Eraser, Image, Globe, Maximize, Workflow, Network, Users, Kanban,
  ListChecks, Calendar, GitBranch, Code, BookOpen, FileText, Shapes, Waypoints, Gauge, Brain, PanelLeft, Bell, BellOff, Inbox, Settings, Map, Mic,
  CornerDownLeft, Search, Pause, Play, Square, X, Columns2, Rows2, Repeat, ArrowRightLeft, Hash, Crosshair, Plus, GitCompare, MessageSquare, LayoutGrid, Terminal, ChevronDown, ChevronRight, RotateCcw, FolderOpen, Ellipsis } from "lucide";

// Lucide line icons (ISC licence), bundled: write <i data-lucide="name"></i> in markup, then paint().
const icons = { Inbox, MousePointer2, Bot, Type, StickyNote, PenLine, Eraser, Image, Globe, Maximize, Workflow, Network, Users, Kanban, ListChecks,
  Calendar, GitBranch, Code, BookOpen, FileText, Shapes, Waypoints, Gauge, Brain, PanelLeft, Bell, BellOff, Settings, Map, Mic, CornerDownLeft,
  Search, Pause, Play, Square, X, Columns2, Rows2, Repeat, ArrowRightLeft, Hash, Crosshair, Plus, GitCompare, MessageSquare, LayoutGrid, Terminal, ChevronDown, ChevronRight, RotateCcw, FolderOpen, Ellipsis };

export function paint(root: Element | Document = document) {
  createIcons({ icons, root: root as any, attrs: { width: 16, height: 16, "stroke-width": 1.75, "aria-hidden": "true" } });
  // Icon-only buttons are named by their tooltip for screen readers.
  root.querySelectorAll<HTMLButtonElement>("button[title]:not([aria-label])").forEach((b) => b.setAttribute("aria-label", b.title));
}
export const ic = (name: string) => `<i data-lucide="${name}"></i>`;
