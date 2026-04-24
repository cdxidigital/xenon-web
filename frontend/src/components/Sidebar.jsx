import React, { useMemo, useState } from "react";
import {
  Shield,
  Search,
  UserPlus,
  Users,
  MessageSquarePlus,
  LogOut,
  Settings,
  Inbox,
  ChevronLeft,
} from "lucide-react";

const colorFromString = (s) => {
  const palette = ["#F5A524", "#F87171", "#60A5FA", "#34D399", "#A78BFA", "#F472B6", "#FBBF24", "#22D3EE"];
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return palette[h % palette.length];
};

export function Avatar({ name, color, size = 40 }) {
  const bg = color || colorFromString(name || "?");
  const initial = (name || "?").trim().charAt(0).toUpperCase();
  return (
    <div
      className="flex-shrink-0 flex items-center justify-center rounded-full font-semibold text-black"
      style={{
        width: size,
        height: size,
        background: bg,
        fontSize: size * 0.42,
      }}
    >
      {initial}
    </div>
  );
}

function fmtTime(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  const now = new Date();
  const sameDay = d.toDateString() === now.toDateString();
  if (sameDay)
    return d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false });
  const yesterday = new Date(now);
  yesterday.setDate(now.getDate() - 1);
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday";
  return d.toLocaleDateString([], { day: "2-digit", month: "short" });
}

export default function Sidebar({
  user,
  conversations,
  activeId,
  onPick,
  presence,
  onOpenProfile,
  onAddContact,
  onNewChat,
  onNewGroup,
  onLogout,
}) {
  const [query, setQuery] = useState("");

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter((c) => {
      const name = convDisplayName(c, user.id).toLowerCase();
      const peerPin = c.members.find((m) => m.id !== user.id)?.pin?.toLowerCase() || "";
      return name.includes(q) || peerPin.includes(q);
    });
  }, [conversations, user.id, query]);

  return (
    <aside
      className="w-full border-r border-white/5 bg-[#09090B] flex flex-col"
      data-testid="sidebar"
    >
      <div className="px-5 pt-5 pb-3 flex items-center gap-3">
        <button
          onClick={onOpenProfile}
          className="flex items-center gap-3 group text-left flex-1 min-w-0 rounded-xl p-1 -m-1 hover:bg-white/[0.03] transition-colors"
          data-testid="open-profile-btn"
        >
          <div className="relative">
            <Avatar name={user.username} color={user.avatar_color} size={40} />
            <span className="absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full bg-[#34D399] border-2 border-[#09090B]" />
          </div>
          <div className="min-w-0">
            <div className="text-sm font-semibold truncate leading-tight">{user.username}</div>
            <div className="mt-0.5">
              <span className="x-pin-chip text-[10px]" data-testid="my-pin">{user.pin}</span>
            </div>
          </div>
        </button>
        <button className="x-btn-icon" onClick={onOpenProfile} data-testid="settings-btn" title="Settings" aria-label="settings">
          <Settings className="w-[18px] h-[18px]" />
        </button>
      </div>

      <div className="px-5 pb-3 flex items-center gap-2">
        <div className="text-[11px] font-semibold text-zinc-500 tracking-[0.2em] uppercase">
          Messages
        </div>
        <div className="flex-1" />
        <button className="x-btn-ghost !py-1 !px-2 text-xs" onClick={onAddContact} data-testid="add-contact-btn">
          <UserPlus className="w-3.5 h-3.5 inline mr-1 -mt-0.5" />
          PIN
        </button>
      </div>

      <div className="px-5 pb-3">
        <div className="relative">
          <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-zinc-500" />
          <input
            className="x-input !pl-9 !py-2 text-sm"
            placeholder="Search name or PIN…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            data-testid="sidebar-search"
          />
        </div>
      </div>

      <div className="px-5 pb-2 flex gap-2">
        <button
          className="x-btn x-btn-secondary flex-1 !py-2 text-xs"
          onClick={onNewChat}
          data-testid="new-chat-btn"
        >
          <MessageSquarePlus className="w-4 h-4" />
          New chat
        </button>
        <button
          className="x-btn x-btn-secondary flex-1 !py-2 text-xs"
          onClick={onNewGroup}
          data-testid="new-group-btn"
        >
          <Users className="w-4 h-4" />
          New group
        </button>
      </div>

      <div className="flex-1 overflow-y-auto px-2 pb-2" data-testid="conversation-list">
        {filtered.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full text-center px-6 py-10">
            <Inbox className="w-10 h-10 text-zinc-700 mb-3" />
            <div className="text-sm text-zinc-400 font-medium">No conversations yet</div>
            <div className="text-xs text-zinc-600 mt-1 max-w-[200px]">
              Tap <span className="text-[#F5A524] font-semibold">PIN</span> above to add a friend
              by their PIN.
            </div>
          </div>
        ) : (
          filtered.map((c) => (
            <ConvRow
              key={c.id}
              conv={c}
              active={activeId === c.id}
              onClick={() => onPick(c.id)}
              myId={user.id}
              presence={presence}
            />
          ))
        )}
      </div>

      <div className="border-t border-white/5 p-3 flex items-center">
        <button
          className="x-btn-ghost !py-1.5 text-xs"
          onClick={onLogout}
          data-testid="logout-btn"
        >
          <LogOut className="w-3.5 h-3.5 inline mr-1.5" />
          Sign out
        </button>
        <div className="flex-1" />
        <div className="flex items-center gap-1.5 text-[10px] tracking-[0.25em] uppercase font-mono text-zinc-600">
          <span className="w-1.5 h-1.5 rounded-full bg-[#34D399] shadow-[0_0_6px_rgba(52,211,153,0.6)]" />
          <Shield className="w-3 h-3" />
          E2E
        </div>
      </div>
    </aside>
  );
}

export function convDisplayName(conv, myId) {
  if (conv.type === "group") return conv.name || "Group";
  const other = conv.members.find((m) => m.id !== myId);
  return other?.username || "Unknown";
}

function ConvRow({ conv, active, onClick, myId, presence }) {
  const name = convDisplayName(conv, myId);
  const other = conv.type === "dm" ? conv.members.find((m) => m.id !== myId) : null;
  const isOnline = other ? presence[other.id] === "online" : false;
  const last = conv.last_message_preview;
  const preview = last
    ? last.kind === "text"
      ? last.sender_id === myId
        ? "You: new message"
        : "Encrypted message"
      : `📎 ${last.kind}`
    : "No messages yet";

  const hasUnread = conv.unread_count > 0;
  return (
    <button
      onClick={onClick}
      className={`group relative w-full flex items-center gap-3 px-3 py-2.5 rounded-xl mb-0.5 transition-colors text-left ${
        active ? "bg-[#18181B]" : "hover:bg-white/[0.03]"
      }`}
      data-testid={`conv-row-${conv.id}`}
    >
      {active && (
        <span
          aria-hidden="true"
          className="absolute left-0 top-1/2 -translate-y-1/2 w-0.5 h-6 rounded-full bg-[#F5A524]"
        />
      )}
      <div className="relative">
        {conv.type === "group" ? (
          <div
            className="w-11 h-11 rounded-full flex items-center justify-center"
            style={{ background: "#27272A", color: "#F5A524" }}
          >
            <Users className="w-5 h-5" />
          </div>
        ) : (
          <Avatar name={other?.username} color={other?.avatar_color} size={44} />
        )}
        {conv.type === "dm" && (
          <span
            className={`absolute -bottom-0.5 -right-0.5 w-3 h-3 rounded-full border-2 border-[#09090B] transition-colors ${
              isOnline ? "bg-[#34D399] shadow-[0_0_8px_rgba(52,211,153,0.6)]" : "bg-[#3F3F46]"
            }`}
          />
        )}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2">
          <span className={`font-semibold text-sm truncate ${hasUnread ? "text-white" : "text-zinc-100"}`}>
            {name}
          </span>
          <span
            className={`text-[10px] ml-auto flex-shrink-0 font-mono tabular-nums ${
              hasUnread ? "text-[#F5A524]" : "text-zinc-600"
            }`}
          >
            {fmtTime(conv.last_message_at)}
          </span>
        </div>
        <div className="flex items-center gap-2 mt-0.5">
          <span className={`text-xs truncate flex-1 ${hasUnread ? "text-zinc-300" : "text-zinc-500"}`}>
            {preview}
          </span>
          {conv.disappearing_seconds > 0 && (
            <span
              className="flex-shrink-0 w-1.5 h-1.5 rounded-full bg-[#F5A524]"
              title="Disappearing messages on"
            />
          )}
          {hasUnread && (
            <span
              className="flex-shrink-0 bg-[#F5A524] text-black text-[10px] font-bold rounded-full min-w-[18px] h-[18px] px-1.5 flex items-center justify-center shadow-[0_4px_10px_-4px_rgba(245,165,36,0.7)]"
              data-testid={`unread-${conv.id}`}
            >
              {conv.unread_count > 99 ? "99+" : conv.unread_count}
            </span>
          )}
        </div>
      </div>
    </button>
  );
}
