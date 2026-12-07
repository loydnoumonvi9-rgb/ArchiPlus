import { initializeApp } from "https://www.gstatic.com/firebasejs/10.12.2/firebase-app.js";
import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateEmail,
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
  setDoc,
  updateDoc,
  query,
  where,
  onSnapshot,
  serverTimestamp
} from "https://www.gstatic.com/firebasejs/10.12.2/firebase-firestore.js";

// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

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

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

// Instance secondaire pour créer un compte archiviste sans déconnecter le Super Admin
const secondaryApp = initializeApp(firebaseConfig, "SecondaryApp");
const secondaryAuth = getAuth(secondaryApp);

// Éléments UI
const toastEl = document.getElementById("toast");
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

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.remove("hidden");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => {
    toastEl.classList.add("hidden");
  }, 3200);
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

function hideAllViews() {
  loginView.classList.add("hidden");
  superAdminView.classList.add("hidden");
  archivistView.classList.add("hidden");
}

function cleanupListeners() {
  if (unsubCompanies) { unsubCompanies(); unsubCompanies = null; }
  if (unsubDepartments) { unsubDepartments(); unsubDepartments = null; }
  if (unsubArchives) { unsubArchives(); unsubArchives = null; }
}

// Connexion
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

// Déconnexion
async function handleLogout() {
  cleanupListeners();
  await signOut(auth);
}
document.getElementById("logout-btn-admin").addEventListener("click", handleLogout);
document.getElementById("logout-btn-archivist").addEventListener("click", handleLogout);

// Observer d'authentification
onAuthStateChanged(auth, async (user) => {
  cleanupListeners();
  hideAllViews();

  if (!user) {
    currentUser = null;
    currentUserData = null;
    loginView.classList.remove("hidden");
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

// Ajouter un champ département
addDeptBtn.addEventListener("click", () => {
  const input = document.createElement("input");
  input.type = "text";
  input.className = "dept-input";
  input.placeholder = "Nom du département (ex. Juridique)";
  input.required = true;
  departmentsInputs.appendChild(input);
});

// Créer société + départements + compte archiviste + liens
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
    // 1. Créer le compte archiviste (e-mail unique requis par Firebase Auth)
    const cred = await createUserWithEmailAndPassword(secondaryAuth, archEmail, archPassword);
    const archUid = cred.user.uid;
    await signOut(secondaryAuth);

    const companyId = "comp_" + slugify(companyName) + "_" + Math.random().toString(36).substring(2, 6);

    // 2. Enregistrer le profil archiviste dans users
    await setDoc(doc(db, "users", archUid), {
      email: archEmail,
      role: "archivist",
      companyId: companyId,
      createdAt: serverTimestamp()
    });

    // 3. Créer la société
    await setDoc(doc(db, "companies", companyId), {
      name: companyName,
      status: "active",
      archivistEmail: archEmail,
      archivistUid: archUid,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    // 4. Créer les départements et préparer les liens d'installation
    const baseUrl = getBaseInstallUrl();
    const linksHtml = [`<p><strong>Société :</strong> ${companyName}</p>`];
    linksHtml.push(`<div class="link-box"><strong>Espace Archiviste :</strong><br/>${baseUrl}?role=archivist&company=${encodeURIComponent(companyId)}</div>`);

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
      linksHtml.push(`
        <div class="link-box">
          <strong>Département ${deptName} :</strong><br/>
          ${deptLink}
        </div>
      `);
    }

    generatedLinksContent.innerHTML = linksHtml.join("");
    generatedLinksBox.classList.remove("hidden");
    createCompanyForm.reset();
    departmentsInputs.innerHTML = `
      <input type="text" class="dept-input" value="Comptabilité" required />
      <input type="text" class="dept-input" value="Ressources Humaines" required />
      <input type="text" class="dept-input" value="Transport" required />
    `;
    showToast("Société créée avec succès !");
  } catch (err) {
    if (err.code === "auth/email-already-in-use") {
      showToast("Erreur : cet e-mail d'archiviste est déjà utilisé.");
    } else {
      showToast("Erreur lors de la création : " + err.message);
    }
  }
});

// Actions sur la liste des sociétés (Bloquer/Débloquer, Modifier archiviste, Voir liens)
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
    const parts = [
      `<p><strong>Société :</strong> ${btn.dataset.name}</p>`,
      `<div class="link-box"><strong>Espace Archiviste :</strong><br/>${baseUrl}?role=archivist&company=${encodeURIComponent(companyId)}</div>`
    ];
    deptSnap.forEach((d) => {
      const data = d.data();
      parts.push(`
        <div class="link-box">
          <strong>Département ${data.name} :</strong><br/>
          ${baseUrl}?install=agent&company=${encodeURIComponent(companyId)}&dept=${encodeURIComponent(d.id)}&token=${encodeURIComponent(data.installToken || "")}
        </div>
      `);
    });
    generatedLinksContent.innerHTML = parts.join("");
    generatedLinksBox.classList.remove("hidden");
    generatedLinksBox.scrollIntoView({ behavior: "smooth" });
  }
});

cancelEditArchivistBtn.addEventListener("click", () => {
  editModal.classList.add("hidden");
});

// Enregistrer modification archiviste (nouvel e-mail unique et/ou mot de passe)
editArchivistForm.addEventListener("submit", async (e) => {
  e.preventDefault();
  const companyId = document.getElementById("edit-company-id").value;
  const oldUid = document.getElementById("edit-old-archivist-uid").value;
  const newEmail = document.getElementById("edit-archivist-email").value.trim();
  const newPassword = document.getElementById("edit-archivist-password").value;

  try {
    // Vérifier si l'e-mail existe déjà dans users
    const qUsers = query(collection(db, "users"), where("email", "==", newEmail));
    const existing = await getDocs(qUsers);
    const conflict = existing.docs.find((d) => d.id !== oldUid);
    if (conflict) {
      showToast("Cet e-mail est déjà utilisé par un autre compte.");
      return;
    }

    let finalUid = oldUid;

    // Si un mot de passe est fourni, on crée un compte Auth avec le nouvel e-mail unique et on bascule le rattachement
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

// ==================== ARCHIVISTE ====================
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

  // Écoute des départements en temps réel
  unsubDepartments = onSnapshot(collection(db, "companies", companyId, "departments"), (snap) => {
    allDepartments = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
    renderDepartmentCards();
  });

  // Écoute des archives de la société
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
      <div class="muted" style="margin:4px 0 0;">fichiers archivés</div>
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
