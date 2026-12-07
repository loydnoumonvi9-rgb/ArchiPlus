import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updatePassword,
  signOut,
  onAuthStateChanged
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  getDoc,
  getDocs,
  addDoc,
  setDoc,
  updateDoc,
  increment,
  query,
  where,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Your web app's Firebase configuration
const firebaseConfig = {
  apiKey: "AIzaSyBRVnGoQWG_LGNC42c_KUfcrq1DaMDA2A8",
  authDomain: "archiplus-2b913.firebaseapp.com",
  projectId: "archiplus-2b913",
  storageBucket: "archiplus-2b913.firebasestorage.app",
  messagingSenderId: "835749879928",
  appId: "1:835749879928:web:c6c3ce771f8cd227f60d8d"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Instance secondaire pour créer ou modifier un compte archiviste sans déconnecter le Super Admin
const secondaryApp = initializeApp(firebaseConfig, "SecondaryApp");
const secondaryAuth = getAuth(secondaryApp);

// Éléments UI
const toastEl = document.getElementById("toast");

// Barre de suggestion en haut (modèle Google Traduction)
const suggestionBar = document.getElementById("archive-suggestion-bar");
const detectedFileNameEl = document.getElementById("detected-file-name");
const detectedFileDeptEl = document.getElementById("detected-file-dept");
const btnConfirmArchive = document.getElementById("btn-confirm-archive");
const btnIgnoreArchive = document.getElementById("btn-ignore-archive");

// Vue Lien Département
const agentInstallView = document.getElementById("agent-install-view");
const agentDeptTitle = document.getElementById("agent-dept-title");
const agentCompanyLabel = document.getElementById("agent-company-label");
const stepInstallBox = document.getElementById("step-install-box");
const btnStepInstall = document.getElementById("btn-step-install");
const stepActivateBox = document.getElementById("step-activate-box");
const btnStepActivate = document.getElementById("btn-step-activate");
const stepBackgroundBox = document.getElementById("step-background-box");
const testFilePicker = document.getElementById("test-file-picker");
const agentError = document.getElementById("agent-error");

// Vue Lien Archiviste
const archivistPortalView = document.getElementById("archivist-portal-view");
const portalCompanyTitle = document.getElementById("portal-company-title");
const portalInstallStep = document.getElementById("portal-install-step");
const btnPortalInstall = document.getElementById("btn-portal-install");
const portalAuthStep = document.getElementById("portal-auth-step");
const portalLoginForm = document.getElementById("portal-login-form");
const portalEmailInput = document.getElementById("portal-email");
const portalPasswordLabel = document.getElementById("portal-password-label");
const portalPasswordInput = document.getElementById("portal-password");
const portalSubmitBtn = document.getElementById("portal-submit-btn");
const portalError = document.getElementById("portal-error");

// Connexion Super Admin & Dashboards
const loginView = document.getElementById("login-view");
const superAdminView = document.getElementById("super-admin-view");
const archivistView = document.getElementById("archivist-view");

const loginForm = document.getElementById("login-form");
const loginError = document.getElementById("login-error");
const adminEmailBadge = document.getElementById("admin-email-badge");

const createCompanyForm = document.getElementById("create-company-form");
const addDeptBtn = document.getElementById("add-dept-btn");
const departmentsInputs = document.getElementById("departments-inputs");
const generatedLinksBox = document.getElementById("generated-links-box");
const generatedLinksContent = document.getElementById("generated-links-content");
const companiesListEl = document.getElementById("companies-list");

const editModal = document.getElementById("edit-archivist-modal");
const editArchivistForm = document.getElementById("edit-archivist-form");
const cancelEditArchivistBtn = document.getElementById("cancel-edit-archivist");

const archivistCompanyTitle = document.getElementById("archivist-company-title");
const archivistUserBadge = document.getElementById("archivist-user-badge");
const suspendedBanner = document.getElementById("suspended-banner");
const archivistActiveContent = document.getElementById("archivist-active-content");
const departmentsCardsEl = document.getElementById("departments-cards");
const resetDeptFilterBtn = document.getElementById("reset-dept-filter-btn");
const archiveSearchInput = document.getElementById("archive-search-input");
const archivesResultsEl = document.getElementById("archives-results");

let currentUser = null;
let currentUserData = null;
let unsubCompanies = null;
let unsubDepartments = null;
let unsubArchives = null;
let selectedDepartmentId = null;
let allArchives = [];
let allDepartments = [];

// Paramètres d'URL
const urlParams = new URLSearchParams(window.location.search);
const isAgentInstallMode = urlParams.get("install") === "agent";
const isArchivistPortalMode = urlParams.get("role") === "archivist";
const targetCompanyId = urlParams.get("company") || "";
const targetDeptId = urlParams.get("dept") || "";
const targetToken = urlParams.get("token") || "";

let agentContext = null;
let pendingDetectedFile = null;
let portalCompanyData = null;

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toastEl.classList.add("hidden");
  }, 3000);
}

function normalizeText(str = "") {
  return str
    .toString()
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim();
}

function slugify(str = "") {
  return normalizeText(str).replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}

function randomToken() {
  return "tok_" + Math.random().toString(36).substring(2, 10) + Math.random().toString(36).substring(2, 6);
}

function getBaseInstallUrl() {
  return window.location.origin + window.location.pathname.replace(/index\.html$/, "");
}

function buildLinkCardHtml(title, url) {
  return `
    <div class="link-box">
      <div class="link-row-top">
        <strong>${title}</strong>
        <button type="button" class="btn btn-small btn-outline copy-link-btn" data-url="${url}">Copier</button>
      </div>
      <a href="${url}" target="_blank" rel="noopener noreferrer">${url}</a>
    </div>
  `;
}

document.addEventListener("click", async (e) => {
  const btn = e.target.closest(".copy-link-btn");
  if (!btn) return;
  try {
    await navigator.clipboard.writeText(btn.dataset.url);
    showToast("Lien copié");
  } catch {
    showToast("Copie impossible");
  }
});

function hideAllViews() {
  loginView.classList.add("hidden");
  superAdminView.classList.add("hidden");
  archivistView.classList.add("hidden");
  agentInstallView.classList.add("hidden");
  archivistPortalView.classList.add("hidden");
}

function cleanupListeners() {
  if (unsubCompanies) { unsubCompanies(); unsubCompanies = null; }
  if (unsubDepartments) { unsubDepartments(); unsubDepartments = null; }
  if (unsubArchives) { unsubArchives(); unsubArchives = null; }
}

// ==================== 1. LIEN DÉPARTEMENT : INSTALLER -> ACTIVER -> ARRIÈRE-PLAN ====================
function getAgentStorageKey() {
  return `archiplus_agent_${targetCompanyId}_${targetDeptId}`;
}

async function initAgentFlow() {
  hideAllViews();
  agentInstallView.classList.remove("hidden");

  if (!targetCompanyId || !targetDeptId) {
    agentError.textContent = "Lien département incomplet.";
    btnStepInstall.disabled = true;
    return;
  }

  try {
    const compSnap = await getDoc(doc(db, "companies", targetCompanyId));
    if (!compSnap.exists()) {
      agentError.textContent = "Société introuvable.";
      btnStepInstall.disabled = true;
      return;
    }

    const comp = compSnap.data();
    agentCompanyLabel.textContent = comp.name;

    if (comp.status !== "active") {
      agentError.textContent = "Société bloquée.";
      btnStepInstall.disabled = true;
      return;
    }

    const deptSnap = await getDoc(doc(db, "companies", targetCompanyId, "departments", targetDeptId));
    if (!deptSnap.exists()) {
      agentError.textContent = "Département introuvable.";
      btnStepInstall.disabled = true;
      return;
    }

    const dept = deptSnap.data();
    agentDeptTitle.textContent = dept.name;

    if (dept.installToken && targetToken && dept.installToken !== targetToken) {
      agentError.textContent = "Lien invalide.";
      btnStepInstall.disabled = true;
      return;
    }

    agentContext = {
      companyId: targetCompanyId,
      companyName: comp.name,
      deptId: targetDeptId,
      deptName: dept.name
    };

    const saved = localStorage.getItem(getAgentStorageKey());
    if (saved) {
      const parsed = JSON.parse(saved);
      if (parsed.installed && parsed.activated) {
        stepInstallBox.classList.add("hidden");
        stepActivateBox.classList.add("hidden");
        stepBackgroundBox.classList.remove("hidden");
      } else if (parsed.installed) {
        stepInstallBox.classList.add("hidden");
        stepActivateBox.classList.remove("hidden");
      }
    }
  } catch (err) {
    agentError.textContent = err.message;
  }
}

btnStepInstall.addEventListener("click", () => {
  localStorage.setItem(getAgentStorageKey(), JSON.stringify({ installed: true, activated: false }));
  stepInstallBox.classList.add("hidden");
  stepActivateBox.classList.remove("hidden");
  showToast("Installé");
});

btnStepActivate.addEventListener("click", () => {
  localStorage.setItem(getAgentStorageKey(), JSON.stringify({ installed: true, activated: true }));
  stepActivateBox.classList.add("hidden");
  stepBackgroundBox.classList.remove("hidden");
  showToast("Activé");
});

function showArchiveSuggestion(file) {
  if (!agentContext || !file) return;
  pendingDetectedFile = file;
  detectedFileNameEl.textContent = file.name;
  detectedFileDeptEl.textContent = agentContext.deptName;
  suggestionBar.classList.remove("hidden");
}

testFilePicker.addEventListener("change", (e) => {
  const file = e.target.files?.[0];
  if (file) {
    showArchiveSuggestion(file);
  }
});

btnIgnoreArchive.addEventListener("click", () => {
  pendingDetectedFile = null;
  testFilePicker.value = "";
  suggestionBar.classList.add("hidden");
});

btnConfirmArchive.addEventListener("click", async () => {
  if (!pendingDetectedFile || !agentContext) return;
  const file = pendingDetectedFile;
  btnConfirmArchive.disabled = true;

  try {
    const ext = file.name.includes(".") ? file.name.split(".").pop().toLowerCase() : "fichier";
    const today = new Date().toISOString().slice(0, 10);
    const cleanBase = slugify(file.name.replace(/\.[^/.]+$/, "")) || "document";
    const generatedFileName = `${cleanBase}_${today}.${ext}`;

    await addDoc(collection(db, "archives"), {
      companyId: agentContext.companyId,
      companyName: agentContext.companyName,
      departmentId: agentContext.deptId,
      departmentName: agentContext.deptName,
      originalFileName: file.name,
      generatedFileName: generatedFileName,
      docType: ext.toUpperCase(),
      docDate: today,
      fileSizeBytes: file.size || 0,
      searchTokens: normalizeText(`${file.name} ${generatedFileName} ${agentContext.deptName} ${ext} ${today}`)
        .split(/\s+/)
        .filter(Boolean),
      createdAt: serverTimestamp()
    });

    await updateDoc(doc(db, "companies", agentContext.companyId, "departments", agentContext.deptId), {
      docCount: increment(1)
    });

    pendingDetectedFile = null;
    testFilePicker.value = "";
    suggestionBar.classList.add("hidden");
    showToast("Archivé");
  } catch (err) {
    showToast("Erreur : " + err.message);
  } finally {
    btnConfirmArchive.disabled = false;
  }
});

// ==================== 2. LIEN ARCHIVISTE : INSTALLATION + PREMIÈRE CONNEXION OU CONNEXION ====================
function getArchivistInstallStorageKey() {
  return `archiplus_archivist_installed_${targetCompanyId}`;
}

async function initArchivistPortal() {
  hideAllViews();
  archivistPortalView.classList.remove("hidden");

  if (!targetCompanyId) {
    portalError.textContent = "Lien archiviste invalide.";
    return;
  }

  const compSnap = await getDoc(doc(db, "companies", targetCompanyId));
  if (!compSnap.exists()) {
    portalError.textContent = "Société introuvable.";
    return;
  }

  portalCompanyData = { id: compSnap.id, ...compSnap.data() };
  portalCompanyTitle.textContent = portalCompanyData.name + " — Archiviste";

  if (portalCompanyData.archivistEmail) {
    portalEmailInput.value = portalCompanyData.archivistEmail;
  }

  const isFirstLogin = !portalCompanyData.passwordSetByArchivist;
  if (isFirstLogin) {
    portalPasswordLabel.textContent = "Définissez votre mot de passe (première connexion)";
    portalSubmitBtn.textContent = "Définir le mot de passe et ouvrir";
  } else {
    portalPasswordLabel.textContent = "Mot de passe";
    portalSubmitBtn.textContent = "Se connecter";
  }

  if (localStorage.getItem(getArchivistInstallStorageKey()) === "true") {
    portalInstallStep.classList.add("hidden");
    portalAuthStep.classList.remove("hidden");
  }
}

btnPortalInstall.addEventListener("click", () => {
  localStorage.setItem(getArchivistInstallStorageKey(), "true");
  portalInstallStep.classList.add("hidden");
  portalAuthStep.classList.remove("hidden");
  showToast("Application Archiviste installée");
});

portalLoginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  portalError.textContent = "";

  const email = portalEmailInput.value.trim();
  const password = portalPasswordInput.value;

  if (!portalCompanyData) return;

  if (
    portalCompanyData.archivistEmail &&
    email.toLowerCase() !== portalCompanyData.archivistEmail.toLowerCase()
  ) {
    portalError.textContent = "Cet e-mail ne correspond pas à l'archiviste de cette société.";
    return;
  }

  const isFirstLogin = !portalCompanyData.passwordSetByArchivist;

  try {
    if (isFirstLogin) {
      // Connexion avec le mot de passe initial défini par le Super Admin, puis définition du propre mot de passe de l'archiviste
      const cred = await signInWithEmailAndPassword(auth, email, password);
      await updatePassword(cred.user, password);
      await updateDoc(doc(db, "companies", portalCompanyData.id), {
        passwordSetByArchivist: true,
        updatedAt: serverTimestamp()
      });
    } else {
      await signInWithEmailAndPassword(auth, email, password);
    }
  } catch (err) {
    portalError.textContent = "Connexion impossible. Vérifiez l'e-mail ou le mot de passe.";
  }
});

// ==================== CONNEXION SUPER ADMIN ====================
loginForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  loginError.textContent = "";
  const email = document.getElementById("login-email").value.trim();
  const password = document.getElementById("login-password").value;

  try {
    await signInWithEmailAndPassword(auth, email, password);
  } catch (err) {
    loginError.textContent = "Identifiants invalides ou compte introuvable.";
  }
});

async function handleLogout() {
  cleanupListeners();
  await signOut(auth);
}
document.getElementById("logout-btn-admin").addEventListener("click", handleLogout);
document.getElementById("logout-btn-archivist").addEventListener("click", handleLogout);

onAuthStateChanged(auth, async (user) => {
  if (isAgentInstallMode) {
    initAgentFlow();
    return;
  }

  cleanupListeners();
  hideAllViews();

  if (!user) {
    currentUser = null;
    currentUserData = null;
    if (isArchivistPortalMode) {
      initArchivistPortal();
    } else {
      loginView.classList.remove("hidden");
    }
    return;
  }

  currentUser = user;
  const userSnap = await getDoc(doc(db, "users", user.uid));

  if (!userSnap.exists()) {
    loginError.textContent = "Profil utilisateur absent dans Firestore.";
    loginView.classList.remove("hidden");
    return;
  }

  currentUserData = userSnap.data();

  if (currentUserData.role === "super_admin") {
    initSuperAdmin();
  } else if (currentUserData.role === "archivist") {
    initArchivist(currentUserData.companyId);
  } else {
    loginError.textContent = "Rôle non reconnu.";
    loginView.classList.remove("hidden");
  }
});

// ==================== SUPER ADMIN ====================
function initSuperAdmin() {
  superAdminView.classList.remove("hidden");
  adminEmailBadge.textContent = "Connecté : " + currentUser.email;

  unsubCompanies = onSnapshot(collection(db, "companies"), async (snapshot) => {
    companiesListEl.innerHTML = "";
    if (snapshot.empty) {
      companiesListEl.innerHTML = `<p class="muted">Aucune société créée pour le moment.</p>`;
      return;
    }

    for (const compDoc of snapshot.docs) {
      const comp = compDoc.data();
      const companyId = compDoc.id;
      const isActive = comp.status === "active";

      const card = document.createElement("div");
      card.className = "company-item";
      card.innerHTML = `
        <div style="display:flex;justify-content:space-between;align-items:center;gap:8px;">
          <strong>${comp.name}</strong>
          <span class="status-pill ${isActive ? "status-active" : "status-suspended"}">
            ${isActive ? "Actif" : "Bloqué"}
          </span>
        </div>
        <p class="muted" style="margin:6px 0 0;">Archiviste : ${comp.archivistEmail || "Non défini"}</p>
        <div class="company-actions">
          <button class="btn btn-small ${isActive ? "btn-danger" : "btn-success"}" data-action="toggle-status" data-id="${companyId}" data-status="${comp.status}">
            ${isActive ? "Bloquer" : "Débloquer"}
          </button>
          <button class="btn btn-small btn-outline" data-action="edit-archivist" data-id="${companyId}" data-name="${comp.name}" data-email="${comp.archivistEmail || ""}" data-uid="${comp.archivistUid || ""}">
            Modifier archiviste
          </button>
          <button class="btn btn-small btn-secondary" data-action="show-links" data-id="${companyId}" data-name="${comp.name}">
            Liens
          </button>
        </div>
      `;
      companiesListEl.appendChild(card);
    }
  });
}

addDeptBtn.addEventListener("click", () => {
  const input = document.createElement("input");
  input.type = "text";
  input.className = "dept-input";
  input.placeholder = "Nom du département (ex. Juridique)";
  input.required = true;
  departmentsInputs.appendChild(input);
});

createCompanyForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const companyName = document.getElementById("company-name").value.trim();
  const deptNames = Array.from(document.querySelectorAll(".dept-input"))
    .map((el) => el.value.trim())
    .filter(Boolean);
  const archEmail = document.getElementById("archivist-email").value.trim();
  const archPassword = document.getElementById("archivist-password").value;

  if (!companyName || deptNames.length === 0) {
    showToast("Indiquez un nom de société et au moins un département.");
    return;
  }

  try {
    const cred = await createUserWithEmailAndPassword(secondaryAuth, archEmail, archPassword);
    const archUid = cred.user.uid;
    await signOut(secondaryAuth);

    const companyId = "comp_" + slugify(companyName) + "_" + Math.random().toString(36).substring(2, 6);

    await setDoc(doc(db, "users", archUid), {
      email: archEmail,
      role: "archivist",
      companyId: companyId,
      createdAt: serverTimestamp()
    });

    await setDoc(doc(db, "companies", companyId), {
      name: companyName,
      status: "active",
      archivistEmail: archEmail,
      archivistUid: archUid,
      passwordSetByArchivist: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    const baseUrl = getBaseInstallUrl();
    const archivistUrl = `${baseUrl}?role=archivist&company=${encodeURIComponent(companyId)}`;
    const linksHtml = [
      `<p><strong>Société :</strong> ${companyName}</p>`,
      buildLinkCardHtml("Lien Archiviste", archivistUrl)
    ];

    for (const deptName of deptNames) {
      const deptId = "dept_" + slugify(deptName) + "_" + Math.random().toString(36).substring(2, 5);
      const token = randomToken();

      await setDoc(doc(db, "companies", companyId, "departments", deptId), {
        name: deptName,
        slug: slugify(deptName),
        installToken: token,
        docCount: 0,
        createdAt: serverTimestamp()
      });

      const deptLink = `${baseUrl}?install=agent&company=${encodeURIComponent(companyId)}&dept=${encodeURIComponent(deptId)}&token=${encodeURIComponent(token)}`;
      linksHtml.push(buildLinkCardHtml(`Lien Département — ${deptName}`, deptLink));
    }

    generatedLinksContent.innerHTML = linksHtml.join("");
    generatedLinksBox.classList.remove("hidden");
    createCompanyForm.reset();
    departmentsInputs.innerHTML = `
      <input type="text" class="dept-input" value="Comptabilité" required />
      <input type="text" class="dept-input" value="Ressources Humaines" required />
      <input type="text" class="dept-input" value="Transport" required />
    `;
    showToast("Société créée !");
  } catch (err) {
    if (err.code === "auth/email-already-in-use") {
      showToast("Erreur : cet e-mail d'archiviste est déjà utilisé.");
    } else {
      showToast("Erreur : " + err.message);
    }
  }
});

companiesListEl.addEventListener("click", async (e) => {
  const btn = e.target.closest("button");
  if (!btn) return;
  const action = btn.dataset.action;
  const companyId = btn.dataset.id;

  if (action === "toggle-status") {
    const currentStatus = btn.dataset.status;
    const nextStatus = currentStatus === "active" ? "suspended" : "active";
    await updateDoc(doc(db, "companies", companyId), {
      status: nextStatus,
      updatedAt: serverTimestamp()
    });
    showToast(nextStatus === "active" ? "Société débloquée." : "Société bloquée.");
  }

  if (action === "edit-archivist") {
    document.getElementById("edit-company-id").value = companyId;
    document.getElementById("edit-old-archivist-uid").value = btn.dataset.uid || "";
    document.getElementById("edit-archivist-email").value = btn.dataset.email || "";
    document.getElementById("edit-archivist-password").value = "";
    document.getElementById("edit-archivist-company-label").textContent = "Société : " + btn.dataset.name;
    editModal.classList.remove("hidden");
  }

  if (action === "show-links") {
    const deptSnap = await getDocs(collection(db, "companies", companyId, "departments"));
    const baseUrl = getBaseInstallUrl();
    const archivistUrl = `${baseUrl}?role=archivist&company=${encodeURIComponent(companyId)}`;
    const parts = [
      `<p><strong>Société :</strong> ${btn.dataset.name}</p>`,
      buildLinkCardHtml("Lien Archiviste", archivistUrl)
    ];
    deptSnap.forEach((d) => {
      const data = d.data();
      const deptLink = `${baseUrl}?install=agent&company=${encodeURIComponent(companyId)}&dept=${encodeURIComponent(d.id)}&token=${encodeURIComponent(data.installToken || "")}`;
      parts.push(buildLinkCardHtml(`Lien Département — ${data.name}`, deptLink));
    });
    generatedLinksContent.innerHTML = parts.join("");
    generatedLinksBox.classList.remove("hidden");
    generatedLinksBox.scrollIntoView({ behavior: "smooth" });
  }
});

cancelEditArchivistBtn.addEventListener("click", () => {
  editModal.classList.add("hidden");
});

editArchivistForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const companyId = document.getElementById("edit-company-id").value;
  const oldUid = document.getElementById("edit-old-archivist-uid").value;
  const newEmail = document.getElementById("edit-archivist-email").value.trim();
  const newPassword = document.getElementById("edit-archivist-password").value;

  try {
    const qUsers = query(collection(db, "users"), where("email", "==", newEmail));
    const existing = await getDocs(qUsers);
    const conflict = existing.docs.find((d) => d.id !== oldUid);
    if (conflict) {
      showToast("Cet e-mail est déjà utilisé par un autre compte.");
      return;
    }

    let finalUid = oldUid;

    if (newPassword) {
      const cred = await createUserWithEmailAndPassword(secondaryAuth, newEmail, newPassword);
      finalUid = cred.user.uid;
      await signOut(secondaryAuth);

      await setDoc(doc(db, "users", finalUid), {
        email: newEmail,
        role: "archivist",
        companyId: companyId,
        createdAt: serverTimestamp()
      });

      if (oldUid && oldUid !== finalUid) {
        await updateDoc(doc(db, "users", oldUid), {
          role: "disabled_archivist",
          companyId: ""
        });
      }
    } else if (oldUid) {
      await updateDoc(doc(db, "users", oldUid), {
        email: newEmail
      });
    }

    await updateDoc(doc(db, "companies", companyId), {
      archivistEmail: newEmail,
      archivistUid: finalUid,
      passwordSetByArchivist: false,
      updatedAt: serverTimestamp()
    });

    editModal.classList.add("hidden");
    showToast("Archiviste mis à jour !");
  } catch (err) {
    if (err.code === "auth/email-already-in-use") {
      showToast("Erreur : cette adresse e-mail est déjà prise dans Firebase Auth.");
    } else {
      showToast("Erreur : " + err.message);
    }
  }
});

// ==================== DASHBOARD ARCHIVISTE ====================
async function initArchivist(companyId) {
  archivistView.classList.remove("hidden");
  archivistUserBadge.textContent = "Archiviste : " + currentUser.email;

  const compSnap = await getDoc(doc(db, "companies", companyId));
  if (!compSnap.exists()) {
    archivistCompanyTitle.textContent = "Société introuvable";
    return;
  }

  const comp = compSnap.data();
  archivistCompanyTitle.textContent = comp.name + " — Archives";

  if (comp.status !== "active") {
    suspendedBanner.classList.remove("hidden");
    archivistActiveContent.classList.add("hidden");
    return;
  }

  suspendedBanner.classList.add("hidden");
  archivistActiveContent.classList.remove("hidden");

  unsubDepartments = onSnapshot(collection(db, "companies", companyId, "departments"), (snap) => {
    allDepartments = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderDepartmentCards();
  });

  const qArchives = query(collection(db, "archives"), where("companyId", "==", companyId));
  unsubArchives = onSnapshot(qArchives, (snap) => {
    allArchives = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderArchives();
  });
}

function renderDepartmentCards() {
  departmentsCardsEl.innerHTML = "";
  if (allDepartments.length === 0) {
    departmentsCardsEl.innerHTML = `<p class="muted">Aucun département configuré.</p>`;
    return;
  }

  allDepartments.forEach((dept) => {
    const isSelected = selectedDepartmentId === dept.id;
    const card = document.createElement("div");
    card.className = `dept-card ${isSelected ? "active-filter" : ""}`;
    card.innerHTML = `
      <div><strong>${dept.name}</strong></div>
      <div class="dept-count">${dept.docCount ?? 0}</div>
      <div class="muted" style="margin:4px 0 0;">fichiers reçus</div>
    `;
    card.addEventListener("click", () => {
      selectedDepartmentId = selectedDepartmentId === dept.id ? null : dept.id;
      resetDeptFilterBtn.classList.toggle("hidden", !selectedDepartmentId);
      renderDepartmentCards();
      renderArchives();
    });
    departmentsCardsEl.appendChild(card);
  });
}

resetDeptFilterBtn.addEventListener("click", () => {
  selectedDepartmentId = null;
  resetDeptFilterBtn.classList.add("hidden");
  renderDepartmentCards();
  renderArchives();
});

archiveSearchInput.addEventListener("input", renderArchives);

function renderArchives() {
  const term = normalizeText(archiveSearchInput.value);

  const filtered = allArchives.filter((item) => {
    if (selectedDepartmentId && item.departmentId !== selectedDepartmentId) {
      return false;
    }
    if (!term) return true;

    const tokens = Array.isArray(item.searchTokens) ? item.searchTokens.join(" ") : "";
    const haystack = normalizeText([
      item.generatedFileName,
      item.originalFileName,
      item.docType,
      item.docDate,
      item.departmentName,
      item.extractedFields?.reference,
      item.extractedFields?.partyOrVehicle,
      tokens
    ].join(" "));

    return haystack.includes(term);
  });

  archivesResultsEl.innerHTML = "";
  if (filtered.length === 0) {
    archivesResultsEl.innerHTML = `<p class="muted">Aucun document trouvé.</p>`;
    return;
  }

  filtered.forEach((docItem) => {
    const row = document.createElement("div");
    row.className = "archive-row";
    row.innerHTML = `
      <strong>${docItem.generatedFileName || docItem.originalFileName || "Document"}</strong>
      <div class="muted" style="margin:4px 0 0;">
        Département : <strong>${docItem.departmentName || "-"}</strong> •
        Type : <strong>${docItem.docType || "-"}</strong> •
        Date : <strong>${docItem.docDate || "-"}</strong>
      </div>
    `;
    archivesResultsEl.appendChild(row);
  });
}
