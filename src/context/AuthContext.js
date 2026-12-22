import { createContext, useContext, useEffect, useState } from "react";
import { auth } from "../firebase/firebase";
import { db } from "../firebase/firebase"; // 👈 Make sure you export db from your firebase.js
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";

const AuthContext = createContext();

export function useAuth() {
  return useContext(AuthContext);
}

export function AuthProvider({ children }) {
  const [currentUser, setCurrentUser] = useState(null);
  const [userData, setUserData] = useState(null); // 👈 Stores name, role, email
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      // Load the profile before publishing the user, so the app never
      // renders a logged-in user without their profile (that state means
      // "no access").
      let profile = null;
      if (user) {
        try {
          const userSnap = await getDoc(doc(db, "users", user.uid));
          if (userSnap.exists()) {
            profile = userSnap.data();
          } else {
            console.warn("User data not found in Firestore.");
          }
        } catch (err) {
          console.error("Error loading profile:", err);
        }
      }
      setCurrentUser(user);
      setUserData(profile);
      setLoading(false);
    });
    return unsub;
  }, []);

  return (
    <AuthContext.Provider value={{ currentUser, userData }}>
      {!loading && children}
    </AuthContext.Provider>
  );
}
