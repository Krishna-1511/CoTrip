import { useEffect, useRef, useState } from "react";
import PropTypes from "prop-types";
import { AlertCircle, MessageSquare, Send, Smile } from "lucide-react";
import api from "../api/axios";

const ActivityFeed = ({ tripId, socket, socketConnected = true, currentUserId }) => {
  const [activities, setActivities] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [newMessage, setNewMessage] = useState("");
  const [emojiOpen, setEmojiOpen] = useState(false);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [activities]);

  useEffect(() => {
    if (!tripId) return;
    let cancelled = false;

    const fetchHistory = async () => {
      setError("");
      try {
        const res = await api.get(`/activities/${tripId}`);
        if (!cancelled) {
          setActivities(Array.isArray(res.data) ? res.data : []);
        }
      } catch (err) {
        if (!cancelled) {
          setError(err?.response?.data?.message || "Failed to load activity feed");
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    fetchHistory();
    return () => {
      cancelled = true;
    };
  }, [tripId]);

  useEffect(() => {
    if (!socket) return undefined;
    const handleReceiveMessage = (message) => {
      setActivities((prev) => {
        if (message?._id && prev.some((item) => item._id === message._id)) {
          return prev;
        }
        return [...prev, message];
      });
    };
    socket.on("receive_message", handleReceiveMessage);
    return () => {
      socket.off("receive_message", handleReceiveMessage);
    };
  }, [socket]);

  const sendMessage = () => {
    const trimmed = newMessage.trim();
    if (!trimmed || !socket || !tripId || !currentUserId) return;
    socket.emit("send_message", {
      tripId,
      userId: currentUserId,
      text: trimmed,
      type: "chat",
    });
    setNewMessage("");
  };

  return (
    <section className="flex h-full min-h-[360px] max-h-[calc(100dvh-100px)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3.5">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-teal-50 text-teal-600">
            <MessageSquare className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-sm font-bold text-slate-900">Crew Feed</h2>
            <p className="text-[10px] text-slate-500">Chat &amp; live updates</p>
          </div>
        </div>
      </div>

      <div className="tripper-scroll flex-1 space-y-3 overflow-y-auto p-4 bg-slate-50/40">
        {error && (
          <div className="flex items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-3 py-2 text-xs text-rose-700">
            <AlertCircle className="h-4 w-4 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {loading ? (
          <div className="space-y-3">
            {[1, 2, 3].map((n) => (
              <div key={n} className="h-10 w-3/4 animate-pulse rounded-2xl bg-slate-200/70" />
            ))}
          </div>
        ) : activities.length === 0 ? (
          <div className="flex h-full flex-col items-center justify-center text-center px-4">
            <MessageSquare className="mb-2 h-6 w-6 text-slate-300" />
            <p className="text-xs font-semibold text-slate-600">No messages yet</p>
            <p className="mt-0.5 text-[11px] text-slate-400">
              Say hi to your crew or add an expense to see live updates here.
            </p>
          </div>
        ) : (
          activities.map((activity) => {
            const senderId = activity?.userId?._id || activity?.userId;
            const isMine = String(senderId) === String(currentUserId);
            const senderName =
              activity?.userId?.username || activity?.username || (isMine ? "You" : "Member");

            if (activity?.type === "system") {
              return (
                <div
                  key={activity._id || `${activity.createdAt}-${activity.text}`}
                  className="text-center"
                >
                  <p className="inline-block rounded-full border border-slate-200/70 bg-white px-3 py-1 text-[11px] font-medium text-slate-500 shadow-sm">
                    {activity.text}
                  </p>
                </div>
              );
            }

            return (
              <div
                key={activity._id || `${activity.createdAt}-${activity.text}`}
                className={`flex ${isMine ? "justify-end" : "justify-start"}`}
              >
                <div className={`flex max-w-[85%] flex-col ${isMine ? "items-end" : "items-start"}`}>
                  <span className="mb-1 px-1 text-[10px] font-medium text-slate-400">
                    {senderName}
                  </span>
                  <div
                    className={`rounded-2xl px-3 py-2 text-xs leading-relaxed shadow-sm ${
                      isMine
                        ? "rounded-br-sm bg-teal-600 text-white"
                        : "rounded-bl-sm border border-slate-200/80 bg-white text-slate-800"
                    }`}
                  >
                    {activity?.text}
                  </div>
                </div>
              </div>
            );
          })
        )}
        <div ref={messagesEndRef} />
      </div>

      <div className="border-t border-slate-100 bg-white p-3">
        {emojiOpen && <div className="mb-2 flex flex-wrap gap-1 rounded-xl bg-slate-50 p-2" aria-label="Choose an emoji">
          {["😊", "😂", "❤️", "🎉", "✨", "🙌", "🌴", "🏔️", "✈️", "🍜"].map((emoji) => <button key={emoji} type="button" onClick={() => setNewMessage((text) => `${text}${emoji}`)} aria-label={`Insert ${emoji}`} className="flex h-9 w-9 items-center justify-center rounded-lg text-lg hover:bg-white">{emoji}</button>)}
        </div>}
        <div className="flex items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2.5 py-1.5 focus-within:border-teal-500 focus-within:bg-white focus-within:ring-2 focus-within:ring-teal-500/20 transition">
          <input
            type="text"
            value={newMessage}
            onChange={(e) => setNewMessage(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") sendMessage();
            }}
            placeholder={socketConnected ? "Message your crew..." : "Reconnecting..."}
            disabled={!socketConnected}
            className="flex-1 bg-transparent px-1 text-xs text-slate-800 placeholder:text-slate-400 focus:outline-none disabled:opacity-60"
          />
          <button type="button" onClick={() => setEmojiOpen((open) => !open)} aria-label={emojiOpen ? "Close emoji picker" : "Open emoji picker"} aria-expanded={emojiOpen} className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-lg text-slate-500 hover:bg-white hover:text-teal-700"><Smile className="h-4 w-4" /></button>
          <button
            type="button"
            onClick={sendMessage}
            disabled={!socketConnected || !newMessage.trim()}
            className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-teal-600 text-white hover:bg-teal-700 disabled:opacity-40 transition"
          >
            <Send className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </section>
  );
};

ActivityFeed.propTypes = {
  tripId: PropTypes.string.isRequired,
  socket: PropTypes.shape({
    on: PropTypes.func,
    off: PropTypes.func,
    emit: PropTypes.func,
  }),
  socketConnected: PropTypes.bool,
  currentUserId: PropTypes.string,
};

export default ActivityFeed;
