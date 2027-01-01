import { auth, db, authReady, onAuthStateChanged } from "./firebase.js";
import { doc, getDoc } from "https://www.gstatic.com/firebasejs/11.10.0/firebase-firestore.js";

const API_BASE = "https://wlwdataapp-backend-api.onrender.com";
const bankSelect = document.getElementById("bank");
const accountInput = document.getElementById("accountNumber");
const amountInput = document.getElementById("amount");
const pinInput = document.getElementById("pin");
const verifyButton = document.getElementById("verifyButton");
const submitButton = document.getElementById("submitButton");
const accountNameBox = document.getElementById("accountNameBox");
const messageBox = document.getElementById("message");
const balanceBox = document.getElementById("walletBalance");
const form = document.getElementById("withdrawForm");

let currentUser = null;
let verifiedAccount = null;
let requestKey = null;
let requestFingerprint = null;

function showMessage(message, type = "error") {
  messageBox.className = `message ${type}`;
  messageBox.textContent = message;
}

function clearMessage() {
  messageBox.className = "message";
  messageBox.textContent = "";
}

function naira(value) {
  return Number(value || 0).toLocaleString("en-NG", {
    style: "currency",
    currency: "NGN",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  });
}

async function getToken() {
  if (!currentUser) throw new Error("Please log in again.");
  return currentUser.getIdToken();
}

async function api(path, options = {}) {
  const token = await getToken();
  const response = await fetch(`${API_BASE}${path}`, {
    ...options,
    headers: {
      "Content-Type": "application/json",
      "Authorization": `Bearer ${token}`,
      ...(options.headers || {})
    }
  });

  let data;
  try {
    data = await response.json();
  } catch {
    throw new Error("The server returned an unreadable response. Please try again.");
  }

  if (!response.ok && !data) {
    throw new Error("Request failed. Please try again.");
  }
  return { response, data };
}

async function loadBanks() {
  bankSelect.innerHTML = '<option value="">Loading banks...</option>';
  const { response, data } = await api("/api/banks");
  if (!response.ok || !data.success || !Array.isArray(data.banks)) {
    throw new Error(data.message || "Could not load banks.");
  }

  bankSelect.innerHTML = '<option value="">Choose your bank</option>';
  data.banks.forEach(bank => {
    const option = document.createElement("option");
    option.value = bank.code;
    option.textContent = bank.name;
    option.dataset.name = bank.name;
    bankSelect.appendChild(option);
  });
}

async function loadBalance() {
  const snapshot = await getDoc(doc(db, "Users", currentUser.uid));
  if (!snapshot.exists()) {
    balanceBox.textContent = "Unavailable";
    return;
  }
  const balanceKobo = Number(snapshot.data().walletBalanceKobo ?? 0);
  if (!Number.isFinite(balanceKobo) || balanceKobo < 0) {
    balanceBox.textContent = "Unavailable";
    return;
  }
  balanceBox.textContent = naira(balanceKobo / 100);
}

function invalidateVerification() {
  verifiedAccount = null;
  accountNameBox.style.display = "none";
  accountNameBox.textContent = "";
}

bankSelect.addEventListener("change", () => {
  invalidateVerification();
  requestKey = null;
  requestFingerprint = null;
  clearMessage();
});

accountInput.addEventListener("input", () => {
  invalidateVerification();
  requestKey = null;
  requestFingerprint = null;
  clearMessage();
  accountInput.value = accountInput.value.replace(/\D/g, "").slice(0, 10);
});

amountInput.addEventListener("input", () => {
  requestKey = null;
  requestFingerprint = null;
});

verifyButton.addEventListener("click", async () => {
  clearMessage();
  invalidateVerification();

  const bankCode = bankSelect.value;
  const accountNumber = accountInput.value.trim();

  if (!bankCode) return showMessage("Please select your bank.");
  if (!/^\d{10}$/.test(accountNumber)) {
    return showMessage("Enter a valid 10-digit account number.");
  }

  verifyButton.disabled = true;
  verifyButton.textContent = "Verifying...";
  try {
    const query = new URLSearchParams({
      account_number: accountNumber,
      bank_code: bankCode
    });
    const { response, data } = await api(`/api/banks/resolve?${query}`);
    if (!response.ok || !data.success || !data.accountName) {
      throw new Error(data.message || "Could not verify this bank account.");
    }

    verifiedAccount = {
      bankCode,
      accountNumber,
      accountName: data.accountName,
      bankName: bankSelect.selectedOptions[0]?.dataset.name || bankSelect.selectedOptions[0]?.textContent || ""
    };
    accountNameBox.textContent = `Account name: ${data.accountName}`;
    accountNameBox.style.display = "block";
    showMessage("Account verified. Check the name before continuing.", "ok");
  } catch (error) {
    showMessage(error.message || "Account verification failed.");
  } finally {
    verifyButton.disabled = false;
    verifyButton.textContent = "Verify account name";
  }
});

form.addEventListener("submit", async event => {
  event.preventDefault();
  clearMessage();

  const bankCode = bankSelect.value;
  const accountNumber = accountInput.value.trim();
  const amountNaira = Number(amountInput.value);
  const pin = pinInput.value.trim();

  if (!verifiedAccount ||
      verifiedAccount.bankCode !== bankCode ||
      verifiedAccount.accountNumber !== accountNumber) {
    return showMessage("Please verify the bank account name first.");
  }
  if (!Number.isFinite(amountNaira) || amountNaira < 100 ||
      Math.round(amountNaira * 100) !== amountNaira * 100) {
    return showMessage("Enter a valid amount. The minimum withdrawal is ₦100.");
  }
  if (!/^\d{4}$/.test(pin)) {
    return showMessage("Enter your 4-digit transaction PIN.");
  }

  const fingerprint = `${bankCode}|${accountNumber}|${amountNaira}`;
  if (!requestKey || requestFingerprint !== fingerprint) {
    requestKey = `wld_${crypto.randomUUID().replace(/-/g, "")}`;
    requestFingerprint = fingerprint;
  }

  submitButton.disabled = true;
  submitButton.textContent = "Submitting...";
  try {
    const { response, data } = await api("/api/wallet/withdraw", {
      method: "POST",
      headers: { "Idempotency-Key": requestKey },
      body: JSON.stringify({
        bankCode,
        bankName: verifiedAccount.bankName,
        accountNumber,
        amountNaira,
        pin
      })
    });

    if (data.balanceKobo !== undefined) {
      balanceBox.textContent = naira(Number(data.balanceKobo) / 100);
    } else {
      // The backend may return an ambiguous provider status; re-read the wallet from Firestore.
      try { await loadBalance(); } catch (balanceError) {
        console.warn("Could not refresh wallet balance:", balanceError);
      }
    }

    if (data.status === "processing" || data.status === "processing_review" ||
        data.status === "awaiting_approval") {
      showMessage(data.message || "Withdrawal submitted. Wait for confirmation and do not submit another request.", "pending");
      pinInput.value = "";
      return;
    }

    if (response.ok && data.success && data.status === "success") {
      showMessage(`${data.message || "Withdrawal successful."} Reference: ${data.reference || "N/A"}`, "ok");
      pinInput.value = "";
      form.reset();
      invalidateVerification();
      requestKey = null;
      requestFingerprint = null;
      return;
    }

    if (data.status === "refunded") {
      showMessage(`${data.message || "Withdrawal failed."} Your wallet was refunded.`, "error");
      pinInput.value = "";
      requestKey = null;
      requestFingerprint = null;
      return;
    }

    throw new Error(data.message || "Withdrawal could not be submitted.");
  } catch (error) {
    // Keep the same key for a retry of the exact same withdrawal.
    showMessage(`${error.message || "Network error."} If you retry this exact request, the same request key will be reused.`, "error");
  } finally {
    submitButton.disabled = false;
    submitButton.textContent = "Withdraw to Bank";
  }
});

async function start() {
  await authReady;
  onAuthStateChanged(auth, async user => {
    if (!user) {
      window.location.replace("login.html");
      return;
    }
    currentUser = user;
    try {
      await Promise.all([loadBanks(), loadBalance()]);
    } catch (error) {
      showMessage(error.message || "Could not initialize withdrawal page.");
      bankSelect.innerHTML = '<option value="">Banks unavailable</option>';
    }
  });
}

start().catch(error => {
  console.error("Withdrawal startup error:", error);
  showMessage("Could not verify your login. Please sign in again.");
});
