// Schedule.js
import { useEffect, useState } from "react";
import { doc, getDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { Clock } from "lucide-react";
import { db } from "../firebase/firebase";
import PageHeader from "../components/PageHeader";
import { useAuth } from "../context/AuthContext";

const days = [
  "monday",
  "tuesday",
  "wednesday",
  "thursday",
  "friday",
  "saturday",
  "sunday",
];

const labels = {
  monday: "Monday",
  tuesday: "Tuesday",
  wednesday: "Wednesday",
  thursday: "Thursday",
  friday: "Friday",
  saturday: "Saturday",
  sunday: "Sunday",
};

// Each store has its own weekly schedule doc in the `schedule` collection.
// Diamond Mall keeps the original "current" doc so existing data stays put.
const stores = [
  { id: "diamond", label: "Diamond Mall", docId: "current" },
  { id: "city", label: "City Mall", docId: "cityMall" },
];

// Who saved a store's schedule last, and when. Stored on the same doc as the
// shifts, but kept apart from them in the page state.
const META_FIELDS = ["updatedAt", "updatedBy", "updatedByUid"];

function splitScheduleDoc(data) {
  const entries = {};
  for (const [key, value] of Object.entries(data)) {
    if (!META_FIELDS.includes(key)) entries[key] = value;
  }
  return {
    entries,
    meta: {
      updatedAt: data.updatedAt?.toDate ? data.updatedAt.toDate() : null,
      updatedBy: data.updatedBy || "",
    },
  };
}

const pad = (n) => String(n).padStart(2, "0");

// "today at 14:32", "yesterday at 09:05", "Sun 20.12 at 18:41"
function formatUpdated(date) {
  const now = new Date();
  const dayStart = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate());
  const daysAgo = Math.round((dayStart(now) - dayStart(date)) / 86400000);
  const time = `${pad(date.getHours())}:${pad(date.getMinutes())}`;
  if (daysAgo === 0) return `today at ${time}`;
  if (daysAgo === 1) return `yesterday at ${time}`;
  const weekday = date.toLocaleDateString("en-GB", { weekday: "short" });
  const year =
    date.getFullYear() === now.getFullYear() ? "" : `.${date.getFullYear()}`;
  return `${weekday} ${pad(date.getDate())}.${pad(date.getMonth() + 1)}${year} at ${time}`;
}

const STORE_PREF_KEY = "schedule.store";

function loadStorePref() {
  try {
    const saved = localStorage.getItem(STORE_PREF_KEY);
    return stores.some((s) => s.id === saved) ? saved : stores[0].id;
  } catch {
    return stores[0].id;
  }
}

function saveStorePref(id) {
  try {
    localStorage.setItem(STORE_PREF_KEY, id);
  } catch {
    // Storage blocked (private mode etc.): the choice just isn't remembered.
  }
}

function Schedule() {
  const { currentUser, userData } = useAuth();
  const currentUserName = userData?.name || userData?.email || "";
  const [activeStoreId, setActiveStoreId] = useState(loadStorePref);
  const [schedules, setSchedules] = useState({});
  const [metas, setMetas] = useState({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const activeStore = stores.find((s) => s.id === activeStoreId);
  const schedule = schedules[activeStoreId] || {};
  const activeMeta = metas[activeStoreId] || {};
  const hasEntries = Object.values(schedule).some(
    (v) => typeof v === "string" && v.trim()
  );

  // 🔹 Fetch every store's schedule once (no DataContext)
  useEffect(() => {
    const fetchSchedules = async () => {
      try {
        const snaps = await Promise.all(
          stores.map((s) => getDoc(doc(db, "schedule", s.docId)))
        );
        const loadedEntries = {};
        const loadedMetas = {};
        stores.forEach((s, i) => {
          const { entries, meta } = splitScheduleDoc(
            snaps[i].exists() ? snaps[i].data() : {}
          );
          loadedEntries[s.id] = entries;
          loadedMetas[s.id] = meta;
        });
        setSchedules(loadedEntries);
        setMetas(loadedMetas);
      } catch (err) {
        console.error("Error fetching schedule:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchSchedules();
  }, []);

  const selectStore = (id) => {
    setActiveStoreId(id);
    saveStorePref(id);
  };

  const handleChange = (day, slot, value) => {
    setSchedules((prev) => ({
      ...prev,
      [activeStoreId]: {
        ...prev[activeStoreId],
        [`${day}${slot}`]: value,
      },
    }));
  };

  // Fields written with every save/reset, so the page can say who changed
  // the schedule last.
  const updateStamp = () => ({
    updatedAt: serverTimestamp(),
    updatedBy: currentUserName,
    updatedByUid: currentUser?.uid || "",
  });

  const markUpdated = () => {
    setMetas((prev) => ({
      ...prev,
      [activeStoreId]: { updatedAt: new Date(), updatedBy: currentUserName },
    }));
  };

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await setDoc(
        doc(db, "schedule", activeStore.docId),
        { ...schedule, ...updateStamp() },
        { merge: true }
      );
      markUpdated();
      alert(`✅ ${activeStore.label} schedule saved!`);
    } catch (err) {
      console.error("Error saving schedule:", err);
      alert(`❌ Failed to save ${activeStore.label} schedule.`);
    } finally {
      setSaving(false);
    }
  };

  const handleReset = async () => {
    if (
      !window.confirm(
        `Are you sure you want to reset the ${activeStore.label} schedule?`
      )
    )
      return;
    setSaving(true);
    try {
      await setDoc(doc(db, "schedule", activeStore.docId), updateStamp());
      setSchedules((prev) => ({ ...prev, [activeStoreId]: {} }));
      markUpdated();
      alert(`✅ ${activeStore.label} schedule reset successfully!`);
    } catch (err) {
      console.error("Error resetting schedule:", err);
      alert(`❌ Failed to reset ${activeStore.label} schedule.`);
    } finally {
      setSaving(false);
    }
  };

  const highlightUser = (text) => {
    if (!text || !currentUserName) return text;
    const parts = text.split(/,\s*/);
    return parts.map((name, i) => {
      const isCurrent = name
        .trim()
        .toLowerCase()
        .includes(currentUserName.toLowerCase());
      return (
        <span key={i} className={isCurrent ? "font-bold text-black" : ""}>
          {name.trim()}
          {i < parts.length - 1 ? ", " : ""}
        </span>
      );
    });
  };

  if (loading) {
    return (
      <div className="text-center mt-10 text-gray-500">Loading schedule...</div>
    );
  }

  const today = new Date()
    .toLocaleDateString("en-US", { weekday: "long" })
    .toLowerCase();

  return (
    <div className="max-w-3xl mx-auto">
      <PageHeader
        title="📅 Weekly Schedule"
        backTo="/"
        backLabel="Go to All Tasks →"
      />

      {/* Store switch: each store has its own schedule */}
      <div
        role="tablist"
        aria-label="Store"
        className="flex gap-1 p-1 mb-4 bg-gray-100 rounded-lg"
      >
        {stores.map((s) => {
          const isActive = s.id === activeStoreId;
          return (
            <button
              key={s.id}
              type="button"
              role="tab"
              aria-selected={isActive}
              onClick={() => selectStore(s.id)}
              className={`flex-1 py-2 rounded-md text-sm font-medium transition ${
                isActive
                  ? "bg-white text-indigo-700 shadow-sm"
                  : "text-gray-600 hover:text-gray-900"
              }`}
            >
              🏬 {s.label}
            </button>
          );
        })}
      </div>

      {/* Last change to this store's schedule */}
      {activeMeta.updatedAt && (
        <p className="flex items-center justify-center gap-1.5 -mt-1 mb-4 text-xs text-gray-500">
          <Clock size={13} aria-hidden="true" className="shrink-0" />
          <span>
            Last updated {formatUpdated(activeMeta.updatedAt)}
            {activeMeta.updatedBy && (
              <>
                {" "}
                by{" "}
                <span className="font-medium text-gray-700">
                  {activeMeta.updatedBy}
                </span>
              </>
            )}
          </span>
        </p>
      )}

      {/* Show schedule instantly, highlight current day */}
      {hasEntries ? (
        <div className="space-y-1.5 mb-6">
          {days.map((day) => {
            const isToday = day === today;

            return (
              <div
                key={day}
                className={`rounded-lg p-2.5 transition ${
                  isToday
                    ? "bg-indigo-50 border-l-4 border-indigo-600 shadow-sm"
                    : "bg-transparent"
                }`}
              >
                <h2
                  className={`font-semibold mb-1 ${
                    isToday ? "text-indigo-700 text-lg" : "text-[#442ad7]"
                  }`}
                >
                  {labels[day]}:
                </h2>
                <ul className="text-sm text-gray-800 ml-2 list-disc pl-4">
                  {day === "sunday" ? (
                    schedule[day] && <li>{highlightUser(schedule[day])}</li>
                  ) : (
                    <>
                      {/* 1st and 2nd shift always show, even when empty, so
                          a gap is visible; the mid shift is optional. */}
                      <li>1: {highlightUser(schedule[`${day}1`])}</li>
                      {schedule[`${day}Mid`] && (
                        <li>- {highlightUser(schedule[`${day}Mid`])}</li>
                      )}
                      <li>2: {highlightUser(schedule[`${day}2`])}</li>
                    </>
                  )}
                </ul>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="text-center text-sm text-gray-500 mb-6 py-6">
          No {activeStore.label} schedule yet.
          {userData?.role === "manager" && " Fill it in below."}
        </p>
      )}

      {/* Editable form for managers */}
      {userData?.role === "manager" && (
        <form onSubmit={handleSubmit} className="space-y-4">
          <h2 className="text-lg font-semibold text-center mb-2">
            ✏️ Edit {activeStore.label} Schedule
          </h2>

          {days.map((day) => (
            <div key={day}>
              <label className="block font-medium mb-1">{labels[day]}</label>
              {day === "sunday" ? (
                <input
                  type="text"
                  value={schedule[day] || ""}
                  onChange={(e) => handleChange(day, "", e.target.value)}
                  className="w-full border px-3 py-2 rounded text-sm"
                  placeholder="e.g. Gresa Florent"
                />
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="text"
                    value={schedule[`${day}1`] || ""}
                    onChange={(e) => handleChange(day, "1", e.target.value)}
                    className="border px-3 py-2 rounded text-sm"
                    placeholder="1st shift (10–16)"
                  />
                  <input
                    type="text"
                    value={schedule[`${day}Mid`] || ""}
                    onChange={(e) => handleChange(day, "Mid", e.target.value)}
                    className="border px-3 py-2 rounded text-sm"
                    placeholder="Mid shift (optional)"
                  />
                  <input
                    type="text"
                    value={schedule[`${day}2`] || ""}
                    onChange={(e) => handleChange(day, "2", e.target.value)}
                    className="border px-3 py-2 rounded text-sm"
                    placeholder="2nd shift (16–22)"
                  />
                </div>
              )}
            </div>
          ))}

          <button
            type="submit"
            disabled={saving}
            className="bg-green-600 hover:bg-green-700 text-white px-4 py-2 rounded"
          >
            {saving ? "Saving..." : `Save ${activeStore.label}`}
          </button>
          <button
            type="button"
            onClick={handleReset}
            disabled={saving}
            className="bg-red-500 hover:bg-red-600 text-white px-4 py-2 rounded ml-4"
          >
            Reset {activeStore.label}
          </button>
        </form>
      )}
    </div>
  );
}

export default Schedule;
