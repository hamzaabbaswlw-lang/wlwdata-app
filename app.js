
import {
  auth,
  db,
  logoutUser,
  onAuthStateChanged,
  authReady
} from "./firebase.js";

import {
  doc,
  getDoc
} from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const SESSION_KEY = "WLWDATA_LOGIN_VERIFIED";

const customerName = document.getElementById("customerName");
const walletBalance = document.getElementById("walletBalance");
const pageMessage = document.getElementById("pageMessage");
const logoutButton = document.getElementById("logoutButton");
const lockMessage = document.getElementById("lockMessage");
const dashboardContent = document.getElementById("dashboardContent");

function showError(message) {
  if (!pageMessage) return;

  pageMessage.textContent = message;
  pageMessage.style.display = "block";
}

function formatNaira(amount) {
  return Number(amount).toLocaleString("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

function showDashboard() {
  if (lockMessage) {
    lockMessage.style.display = "none";
  }

  if (dashboardContent) {
    dashboardContent.style.display = "block";
  }
}

function lockDashboard() {
  sessionStorage.removeItem(SESSION_KEY);
  window.location.replace("login.html");
}

async function loadDashboard(user) {

  if (customerName) {
    customerName.textContent =
      user.email || user.displayName || "Customer";
  }

  if (walletBalance) {
    walletBalance.textContent = "Loading...";
  }

  try {

    const snapshot = await getDoc(
      doc(db, "Users", user.uid)
    );

    const profile = snapshot.exists()
      ? snapshot.data()
      : {};

    if (customerName) {
      customerName.textContent =
        profile.fullName ||
        profile.fullname ||
        profile.username ||
        user.displayName ||
        user.email ||
        "Customer";
    }

    const balanceKobo = Number(
      profile.walletBalanceKobo ?? 0
    );

    if (
      Number.isFinite(balanceKobo) &&
      balanceKobo >= 0
    ) {

      if (walletBalance) {
        walletBalance.textContent =
          formatNaira(balanceKobo / 100);
      }

    } else {

      if (walletBalance) {
        walletBalance.textContent = "Unavailable";
      }

      showError(
        "Wallet balance information is invalid."
      );
    }

  } catch (error) {

    console.error("Dashboard error:", error);

    if (walletBalance) {
      walletBalance.textContent = "Unavailable";
    }

    showError(
      "Could not load your account. Please check your network and retry."
    );
  }
}

async function startDashboard() {

  try {

    await authReady;

    onAuthStateChanged(auth, async user => {

      if (!user) {
        lockDashboard();
        return;
      }

      if (
        sessionStorage.getItem(SESSION_KEY) !== "yes"
      ) {
        lockDashboard();
        return;
      }

      showDashboard();

      await loadDashboard(user);

    });

  } catch (error) {

    console.error("Dashboard startup error:", error);

    if (lockMessage) {
      lockMessage.innerHTML = `
        <div style="font-size:40px">📡</div>

        <h3 style="margin:12px 0">
          Connection problem
        </h3>

        <p style="font-weight:normal">
          WLWDATA could not verify your login.
          Please check your network.
        </p>

        <button
          class="retry-btn"
          onclick="location.reload()"
        >
          Retry
        </button>
      `;
    }
  }
}

if (logoutButton) {

  logoutButton.addEventListener(
    "click",
    async () => {

      logoutButton.disabled = true;

      try {

        sessionStorage.removeItem(SESSION_KEY);

        await logoutUser();

        window.location.replace("login.html");

      } catch (error) {

        console.error("Logout error:", error);

        showError(
          "Logout failed. Please try again."
        );

        logoutButton.disabled = false;
      }
    }
  );
}

startDashboard();
  
