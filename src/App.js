import { useState, useEffect } from "react";
import {
  BrowserRouter as Router,
  Routes,
  Route,
  Navigate,
  Link,
  useLocation,
} from "react-router-dom";

import { doc, getDoc } from "firebase/firestore";
import { db } from "./firebase/firebase";
import { useAuth } from "./context/AuthContext";

import SideMenu from "./pages/sideMenu";
import TaskList from "./components/TaskList";
import TaskDetail from "./components/TaskDetail/TaskDetail";
import Login from "./pages/Login";
import Logout from "./pages/Logout";
import Admin from "./pages/Admin";
import ForgotPassword from "./pages/ForgotPassword";
import Schedule from "./pages/Schedule";
import Settings from "./pages/Settings";
import EmployeeList from "./pages/EmployeeList";
import EmployeeTasks from "./pages/EmployeeTasks";
import PageHeader from "./components/PageHeader";

function TaskDetailWithSettings({ userId }) {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchSettings = async () => {
      const ref = doc(db, "users", userId, "settings", "preferences");
      const snap = await getDoc(ref);
      setSettings(snap.exists() ? snap.data() : {});
      setLoading(false);
    };
    fetchSettings();
  }, [userId]);

  if (loading) {
    return (
      <p className="text-center mt-8 text-sm text-gray-500">
        Loading task settings...
      </p>
    );
  }

  return <TaskDetail collapseSubtasks={settings?.collapseCompletedSubtasks} />;
}

// Opening the app (a fresh load at "/", e.g. from the home-screen icon) lands
// on the schedule. Links to "/" inside the app still show the task list:
// react-router only gives the very first location of a fresh load the
// "default" key.
function HomeRoute({ children }) {
  const location = useLocation();
  if (location.key === "default") return <Navigate to="/schedule" replace />;
  return children;
}

// Shown to someone who can log in but has no active profile (never added
// by a manager, or their login was turned off). Firestore rules block their
// data reads anyway; this just explains why the app is empty.
function NoAccess({ email }) {
  return (
    <div className="max-w-sm mx-auto text-center py-10">
      <h1 className="text-xl font-bold mb-2">No access</h1>
      <p className="text-sm text-gray-600 mb-4">
        {email ? <strong>{email}</strong> : "This account"} isn't on the team.
        Ask a manager to give you access.
      </p>
      <Logout />
    </div>
  );
}

function App() {
  const [triggerFetch, setTriggerFetch] = useState(false);
  const { currentUser, userData } = useAuth();
  const hasAccess =
    !!userData &&
    userData.disabled !== true &&
    ["employee", "manager"].includes(userData.role);
  const isManager = hasAccess && userData.role === "manager";

  if (currentUser && !hasAccess) {
    return (
      <Router>
        <div className="min-h-screen bg-soft text-primary font-sans px-3 py-3 sm:px-4 sm:py-6">
          <NoAccess email={currentUser.email} />
        </div>
      </Router>
    );
  }

  return (
    <Router>
      <div className="min-h-screen bg-soft text-primary font-sans px-3 py-3 sm:px-4 sm:py-6">
        <SideMenu />
        <div className="max-w-2xl mx-auto">
          <Routes>
            <Route
              path="/"
              element={
                currentUser ? (
                  <HomeRoute>
                    <PageHeader
                      title="Task Manager B1.2"
                      subtitle="Stay on top of your goals, one task at a time."
                    >
                      {userData?.role === "manager" && (
                        <div className="mt-1.5 flex items-center justify-center gap-4">
                          <Link
                            to="/my-tasks"
                            className="text-sm text-blue-600 hover:underline"
                          >
                            My Tasks
                          </Link>
                          <Link
                            to="/employees"
                            className="text-sm text-blue-600 hover:underline"
                          >
                            Employees
                          </Link>
                        </div>
                      )}
                    </PageHeader>

                    <div>
                      <TaskList
                        triggerFetch={triggerFetch}
                        setTriggerFetch={setTriggerFetch}
                        userId={currentUser.uid}
                      />
                    </div>
                  </HomeRoute>
                ) : (
                  <Navigate to="/login" />
                )
              }
            />

            <Route
              path="/my-tasks"
              element={
                currentUser && userData?.role === "manager" ? (
                  <>
                    <PageHeader
                      title="My Tasks"
                      backTo="/"
                      backLabel="← Back to All Tasks"
                    />
                    <TaskList
                      triggerFetch={triggerFetch}
                      setTriggerFetch={setTriggerFetch}
                      userId={currentUser.uid}
                      filterToMyTasks={true}
                    />
                  </>
                ) : (
                  <Navigate to="/" />
                )
              }
            />

            <Route
              path="/employees"
              element={
                currentUser ? <EmployeeList /> : <Navigate to="/login" />
              }
            />

            <Route
              path="/employees/:id"
              element={
                currentUser ? <EmployeeTasks /> : <Navigate to="/login" />
              }
            />

            <Route
              path="/task/:id"
              element={
                currentUser ? (
                  <TaskDetailWithSettings userId={currentUser.uid} />
                ) : (
                  <Navigate to="/login" />
                )
              }
            />

            <Route
              path="/settings"
              element={currentUser ? <Settings /> : <Navigate to="/login" />}
            />
            <Route
              path="/schedule"
              element={currentUser ? <Schedule /> : <Navigate to="/login" />}
            />
            <Route
              path="/login"
              element={!currentUser ? <Login /> : <Navigate to="/schedule" />}
            />
            <Route
              path="/admin"
              element={
                isManager ? (
                  <Admin />
                ) : (
                  <Navigate to={currentUser ? "/schedule" : "/login"} />
                )
              }
            />
            <Route
              path="/forgot-password"
              element={
                !currentUser ? <ForgotPassword /> : <Navigate to="/schedule" />
              }
            />
            {/* Old links (e.g. the removed /signup) and typos */}
            <Route path="*" element={<Navigate to="/schedule" replace />} />
          </Routes>
        </div>
      </div>
    </Router>
  );
}

export default App;
