// Admin.js: managers add people, change roles/passwords and turn logins
// on/off. Everything goes through the manageUsers Cloud Function; the app
// can't write profiles or create logins itself.
import { useCallback, useEffect, useState } from "react";
import { httpsCallable } from "firebase/functions";
import { functions } from "../firebase/firebase";
import { useAuth } from "../context/AuthContext";
import PageHeader from "../components/PageHeader";

const manageUsers = httpsCallable(functions, "manageUsers");

const ROLE_LABELS = { employee: "Employee", manager: "Manager" };

const inputClass = "w-full border px-3 py-2 rounded text-sm bg-white";

const pad = (n) => String(n).padStart(2, "0");

function formatDate(value) {
  const d = value ? new Date(value) : null;
  if (!d || isNaN(d)) return "";
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()}`;
}

// Easy to read out or type on a phone: no 0/O or 1/l/I.
function generatePassword() {
  const chars = "abcdefghjkmnpqrstuvwxyz23456789";
  const bytes = new Uint32Array(8);
  window.crypto.getRandomValues(bytes);
  const s = Array.from(bytes, (b) => chars[b % chars.length]).join("");
  return `${s.slice(0, 4)}-${s.slice(4)}`;
}

function loginText({ email, password }) {
  return [
    "Maison de Parfum – schedule app",
    window.location.origin,
    `Email: ${email}`,
    `Password: ${password}`,
  ].join("\n");
}

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className="block text-sm font-medium mb-1">{label}</span>
      {children}
      {hint && <span className="block text-xs text-gray-500 mt-1">{hint}</span>}
    </label>
  );
}

function RolePicker({ value, onChange, disabled }) {
  return (
    <div className="flex gap-1 p-1 bg-gray-100 rounded-lg">
      {Object.entries(ROLE_LABELS).map(([role, label]) => (
        <button
          key={role}
          type="button"
          disabled={disabled}
          aria-pressed={value === role}
          onClick={() => onChange(role)}
          className={`flex-1 py-1.5 rounded-md text-sm font-medium transition disabled:opacity-60 ${
            value === role
              ? "bg-white text-indigo-700 shadow-sm"
              : "text-gray-600"
          }`}
        >
          {label}
        </button>
      ))}
    </div>
  );
}

// mode: "add" (new login), "edit" (existing person), "grant" (login that
// has no profile yet: only name and role are needed).
function PersonForm({ mode, person, isSelf, busy, onSubmit, onCancel }) {
  const [name, setName] = useState(person?.name || "");
  const [email, setEmail] = useState(person?.email || "");
  const [role, setRole] = useState(person?.role || "employee");
  const [password, setPassword] = useState(
    mode === "add" ? generatePassword() : ""
  );

  const submitLabel = {
    add: "Create login",
    edit: "Save changes",
    grant: "Give access",
  }[mode];

  const handleSubmit = (e) => {
    e.preventDefault();
    onSubmit({ name: name.trim(), email: email.trim(), role, password });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3">
      <Field label="Name" hint="Spell it as on the schedule, so their shifts show in bold.">
        <input
          value={name}
          onChange={(e) => setName(e.target.value)}
          className={inputClass}
          required
        />
      </Field>

      {mode !== "grant" && (
        <Field label="Email">
          <input
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoCapitalize="none"
            autoCorrect="off"
            className={inputClass}
            required
          />
        </Field>
      )}

      {mode !== "grant" && (
        <Field
          label={mode === "add" ? "Password" : "New password"}
          hint={
            mode === "add"
              ? "At least 6 characters. You'll be able to copy it after."
              : "Leave empty to keep their current password."
          }
        >
          <div className="flex gap-2">
            <input
              type="text"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              minLength={6}
              required={mode === "add"}
              className={`${inputClass} font-mono`}
            />
            <button
              type="button"
              onClick={() => setPassword(generatePassword())}
              className="shrink-0 px-3 py-2 rounded border text-sm text-gray-700 hover:bg-gray-50"
            >
              Generate
            </button>
          </div>
        </Field>
      )}

      <div>
        <span className="block text-sm font-medium mb-1">Role</span>
        <RolePicker value={role} onChange={setRole} disabled={isSelf} />
        <span className="block text-xs text-gray-500 mt-1">
          {isSelf
            ? "You can't change your own role."
            : "Managers can edit the schedule and use this page."}
        </span>
      </div>

      <div className="flex gap-2 pt-1">
        <button
          type="submit"
          disabled={busy}
          className="flex-1 bg-green-600 hover:bg-green-700 disabled:opacity-60 text-white px-4 py-2 rounded text-sm font-medium"
        >
          {busy ? "Saving..." : submitLabel}
        </button>
        <button
          type="button"
          onClick={onCancel}
          className="px-4 py-2 rounded border text-sm text-gray-700 hover:bg-gray-50"
        >
          Cancel
        </button>
      </div>
    </form>
  );
}

function Notice({ notice, onClose }) {
  const [copied, setCopied] = useState(false);
  if (!notice) return null;
  const isError = notice.kind === "error";

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(loginText(notice.details));
      setCopied(true);
    } catch {
      setCopied(false);
      alert(loginText(notice.details));
    }
  };

  return (
    <div
      role={isError ? "alert" : "status"}
      className={`mb-4 rounded-lg border p-3 text-sm ${
        isError
          ? "bg-red-50 border-red-200 text-red-800"
          : "bg-green-50 border-green-200 text-green-900"
      }`}
    >
      <div className="flex items-start gap-2">
        <p className="flex-1">{notice.text}</p>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="text-gray-500 hover:text-gray-800"
        >
          ✕
        </button>
      </div>
      {notice.details && (
        <div className="mt-2 rounded bg-white border border-green-200 p-2">
          <p className="text-xs text-gray-500 mb-1">
            Send them these login details:
          </p>
          <p className="font-mono text-xs break-all">
            {notice.details.email}
            <br />
            {notice.details.password}
          </p>
          <button
            type="button"
            onClick={copy}
            className="mt-2 w-full bg-indigo-600 hover:bg-indigo-700 text-white rounded px-3 py-1.5 text-sm"
          >
            {copied ? "✓ Copied" : "Copy login details"}
          </button>
        </div>
      )}
    </div>
  );
}

function Admin() {
  const { currentUser } = useAuth();
  const myUid = currentUser?.uid;
  const [people, setPeople] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");
  const [notice, setNotice] = useState(null);
  const [busyId, setBusyId] = useState(null);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState(null);

  const load = useCallback(async () => {
    try {
      const res = await manageUsers({ action: "list" });
      setPeople(res.data.people || []);
      setLoadError("");
    } catch (err) {
      console.error("Error loading team:", err);
      setLoadError(err.message || "Couldn't load the team.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const showNotice = (value) => {
    setNotice({ ...value, id: Date.now() });
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  // Runs one manageUsers action, reports the result and reloads the list.
  const run = async (id, data, successText, details = null) => {
    setBusyId(id);
    setNotice(null);
    try {
      await manageUsers(data);
      showNotice({ kind: "ok", text: successText, details });
      await load();
      return true;
    } catch (err) {
      console.error("manageUsers failed:", err);
      showNotice({
        kind: "error",
        text: err.message || "Something went wrong. Try again.",
      });
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const handleAdd = async (values) => {
    const ok = await run(
      "new",
      { action: "create", ...values },
      `✅ ${values.name} can now log in.`,
      { email: values.email.toLowerCase(), password: values.password }
    );
    if (ok) setAdding(false);
  };

  const handleEdit = async (person, values) => {
    const data = { action: "update", uid: person.uid };
    if (values.name !== person.name) data.name = values.name;
    if (values.role !== person.role && person.uid !== myUid) {
      data.role = values.role;
    }
    if (values.email.toLowerCase() !== person.email) data.email = values.email;
    if (values.password) data.password = values.password;
    if (Object.keys(data).length === 2) {
      setOpenId(null);
      return;
    }
    const ok = await run(
      person.uid,
      data,
      `✅ Saved ${values.name}.`,
      values.password
        ? { email: values.email.toLowerCase(), password: values.password }
        : null
    );
    if (ok) setOpenId(null);
  };

  const handleGrant = async (person, values) => {
    const ok = await run(
      person.uid,
      { action: "update", uid: person.uid, name: values.name, role: values.role },
      `✅ ${values.name} now has access.`
    );
    if (ok) setOpenId(null);
  };

  const handleToggle = async (person) => {
    const turnOff = !person.disabled;
    const label = person.name || person.email;
    if (
      turnOff &&
      !window.confirm(
        `Turn off ${label}'s login? They'll be signed out and can't open the app until you turn it back on.`
      )
    )
      return;
    const ok = await run(
      person.uid,
      { action: "update", uid: person.uid, disabled: turnOff },
      turnOff
        ? `${label}'s login is off.`
        : `✅ ${label} can log in again.`
    );
    if (ok) setOpenId(null);
  };

  const handleDelete = async (person) => {
    const label = person.name || person.email;
    if (
      !window.confirm(
        `Delete ${label}'s login and profile for good? This can't be undone.\n\nTip: "Turn off login" is reversible.`
      )
    )
      return;
    const ok = await run(
      person.uid,
      { action: "delete", uid: person.uid },
      `${label} was deleted.`
    );
    if (ok) setOpenId(null);
  };

  const byName = (a, b) =>
    (a.name || a.email).localeCompare(b.name || b.email);
  const team = people
    .filter((p) => p.hasProfile)
    .sort(
      (a, b) =>
        a.disabled - b.disabled ||
        (a.role === "manager" ? 0 : 1) - (b.role === "manager" ? 0 : 1) ||
        byName(a, b)
    );
  const strays = people.filter((p) => !p.hasProfile).sort(byName);
  const activeCount = team.filter((p) => !p.disabled).length;

  return (
    <div className="max-w-xl mx-auto">
      <PageHeader
        title="🔐 Admin"
        subtitle="Team & logins"
        backTo="/schedule"
        backLabel="← Back to Schedule"
      />

      <Notice
        key={notice?.id}
        notice={notice}
        onClose={() => setNotice(null)}
      />

      {!adding ? (
        <button
          type="button"
          onClick={() => {
            setAdding(true);
            setOpenId(null);
          }}
          className="w-full mb-4 bg-indigo-600 hover:bg-indigo-700 text-white rounded-lg px-4 py-2.5 font-medium"
        >
          + Add person
        </button>
      ) : (
        <section className="mb-4 rounded-lg border border-indigo-200 bg-white p-3 shadow-sm">
          <h2 className="font-semibold mb-3">New person</h2>
          <PersonForm
            mode="add"
            busy={busyId === "new"}
            onSubmit={handleAdd}
            onCancel={() => setAdding(false)}
          />
        </section>
      )}

      {loading ? (
        <p className="text-center text-gray-500 py-8">Loading team...</p>
      ) : loadError ? (
        <div className="text-center py-8">
          <p className="text-red-600 text-sm mb-2">{loadError}</p>
          <button
            type="button"
            onClick={() => {
              setLoading(true);
              load();
            }}
            className="text-sm text-blue-600 underline"
          >
            Try again
          </button>
        </div>
      ) : (
        <>
          <h2 className="text-sm font-semibold text-gray-600 mb-2">
            Team · {activeCount} with access
          </h2>
          <ul className="space-y-2 mb-6">
            {team.map((person) => {
              const isSelf = person.uid === myUid;
              const isOpen = openId === person.uid;
              const busy = busyId === person.uid;
              return (
                <li
                  key={person.uid}
                  className={`rounded-lg border bg-white p-3 ${
                    person.disabled ? "opacity-70" : ""
                  }`}
                >
                  <div className="flex items-start gap-2">
                    <div className="flex-1 min-w-0">
                      <p className="font-medium flex flex-wrap items-center gap-1.5">
                        {person.name || "(no name)"}
                        {isSelf && (
                          <span className="text-xs text-gray-500">(you)</span>
                        )}
                        <span
                          className={`text-xs px-1.5 py-0.5 rounded ${
                            person.role === "manager"
                              ? "bg-indigo-100 text-indigo-700"
                              : "bg-gray-100 text-gray-700"
                          }`}
                        >
                          {ROLE_LABELS[person.role] || person.role || "No role"}
                        </span>
                        {person.disabled && (
                          <span className="text-xs px-1.5 py-0.5 rounded bg-red-100 text-red-700">
                            {person.hasLogin ? "Login off" : "No login"}
                          </span>
                        )}
                      </p>
                      <p className="text-sm text-gray-600 truncate">
                        {person.email}
                      </p>
                      {person.lastSeen && (
                        <p className="text-xs text-gray-400">
                          Last active {formatDate(person.lastSeen)}
                        </p>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        setOpenId(isOpen ? null : person.uid);
                        setAdding(false);
                      }}
                      className="shrink-0 text-sm text-blue-600 px-2 py-1 rounded hover:bg-blue-50"
                    >
                      {isOpen ? "Close" : "Edit"}
                    </button>
                  </div>

                  {isOpen && (
                    <div className="mt-3 pt-3 border-t space-y-3">
                      {person.hasLogin ? (
                        <PersonForm
                          mode="edit"
                          person={person}
                          isSelf={isSelf}
                          busy={busy}
                          onSubmit={(values) => handleEdit(person, values)}
                          onCancel={() => setOpenId(null)}
                        />
                      ) : (
                        <p className="text-sm text-gray-600">
                          This profile has no login. Delete it, then add the
                          person again.
                        </p>
                      )}
                      {!isSelf && (
                        <div className="flex gap-2 pt-2 border-t">
                          {person.hasLogin && (
                            <button
                              type="button"
                              disabled={busy}
                              onClick={() => handleToggle(person)}
                              className="flex-1 px-3 py-2 rounded border text-sm text-gray-700 hover:bg-gray-50 disabled:opacity-60"
                            >
                              {person.disabled
                                ? "Turn login back on"
                                : "Turn off login"}
                            </button>
                          )}
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDelete(person)}
                            className="flex-1 px-3 py-2 rounded border border-red-200 text-sm text-red-600 hover:bg-red-50 disabled:opacity-60"
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </div>
                  )}
                </li>
              );
            })}
          </ul>

          {strays.length > 0 && (
            <>
              <h2 className="text-sm font-semibold text-gray-600 mb-1">
                Logins without access
              </h2>
              <p className="text-xs text-gray-500 mb-2">
                These accounts can log in but see nothing. Give them access or
                delete them.
              </p>
              <ul className="space-y-2 mb-6">
                {strays.map((person) => {
                  const isOpen = openId === person.uid;
                  const busy = busyId === person.uid;
                  return (
                    <li
                      key={person.uid}
                      className="rounded-lg border border-amber-200 bg-amber-50 p-3"
                    >
                      <p className="text-sm font-medium break-all">
                        {person.email || person.uid}
                      </p>
                      {person.created && (
                        <p className="text-xs text-gray-500">
                          Created {formatDate(person.created)}
                        </p>
                      )}
                      {isOpen ? (
                        <div className="mt-3 pt-3 border-t border-amber-200">
                          <PersonForm
                            mode="grant"
                            person={person}
                            busy={busy}
                            onSubmit={(values) => handleGrant(person, values)}
                            onCancel={() => setOpenId(null)}
                          />
                        </div>
                      ) : (
                        <div className="flex gap-2 mt-2">
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => {
                              setOpenId(person.uid);
                              setAdding(false);
                            }}
                            className="flex-1 px-3 py-2 rounded bg-white border text-sm text-gray-800 hover:bg-gray-50"
                          >
                            Give access
                          </button>
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => handleDelete(person)}
                            className="flex-1 px-3 py-2 rounded bg-white border border-red-200 text-sm text-red-600 hover:bg-red-50 disabled:opacity-60"
                          >
                            Delete
                          </button>
                        </div>
                      )}
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </>
      )}
    </div>
  );
}

export default Admin;
