import { initializeApp } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-app.js";

import {
  getAuth,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signOut,
  onAuthStateChanged,
  setPersistence,
  browserSessionPersistence
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-auth.js";

import {
  getFirestore,
  doc,
  setDoc,
  getDoc,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyD_QTscvAirVHCrGGnZnWudYt-ud0CA9-w",
  authDomain: "wlwdata-live.firebaseapp.com",
  projectId: "wlwdata-live",
  storageBucket: "wlwdata-live.firebasestorage.app",
  messagingSenderId: "134105081411",
  appId: "1:134105081411:web:231216d64424869e6416f6",
  measurementId: "G-1QX2TDS6VD"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Use session persistence
const authReady = setPersistence(
  auth,
  browserSessionPersistence
);

async function registerUser(fullName, email, password, phone) {
  await authReady;

  const cleanName = fullName.trim();
  const cleanEmail = email.trim().toLowerCase();
  const cleanPhone = (phone || "").trim();

  if (!cleanName || !cleanEmail || !password) {
    throw new Error("Please fill in all required fields.");
  }

  if (password.length < 6) {
    throw new Error("Password must contain at least 6 characters.");
  }

  const credential = await createUserWithEmailAndPassword(
    auth,
    cleanEmail,
    password
  );

  const user = credential.user;

  const username =
    cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "").slice(0, 20)
    || "user";

  try {
    await setDoc(doc(db, "Users", user.uid), {
      uid: user.uid,
      fullName: cleanName,
      username,
      email: cleanEmail,
      phone: cleanPhone,
      createdAt: serverTimestamp()
    });

    return user;
  } catch (error) {
    console.error("Profile save failed:", error);
    throw new Error(
      "Your account was created, but your profile could not be saved. Please contact support."
    );
  }
}

async function loginUser(email, password) {
  await authReady;

  const credential = await signInWithEmailAndPassword(
    auth,
    email.trim().toLowerCase(),
    password
  );

  return credential.user;
}

async function getUserProfile(uid) {
  const snapshot = await getDoc(doc(db, "Users", uid));
  return snapshot.exists() ? snapshot.data() : null;
}

async function logoutUser() {
  await authReady;
  await signOut(auth);
}

export {
  app,
  auth,
  db,
  authReady,
  registerUser,
  loginUser,
  getUserProfile,
  logoutUser,
  onAuthStateChanged
};
