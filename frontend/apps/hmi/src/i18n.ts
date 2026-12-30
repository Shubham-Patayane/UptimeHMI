export const languages = { en: "English", fr: "Français" } as const;
export type Lang = keyof typeof languages;

const en = {
  overview: "Overview",
  screens: "Operator screens",
  historian: "Trends",
  alarms: "Alarms",
  dataLogging: "Data logging",
  reports: "Reports",
  recipes: "Presets",
  sequences: "Sequences",
  logic: "Logic",
  opc: "PLC connection",
  tags: "Tag monitor",
  designer: "Screen designer",
  activity: "Activity log",
  project: "Project",
  operations: "Operations",
  engineering: "Engineering",
  connected: "Station connected",
  reconnecting: "Station offline · retrying…",
  offline: "Station offline",
  controlRoom: "Control room",
  systemMap: "System map",
  usersRoles: "Users & roles",
  signInLog: "Sign-in log",
  administration: "Administration",
  about: "About UptimeHMI",
  signOut: "Sign out",
  setUpSignIn: "Set up sign-in",
  fullscreen: "Full screen",
  exitFullscreen: "Exit full screen",
  username: "Username",
  password: "Password",
  station: "Station",
  preview: "Preview",
  edit: "Edit",
};
type Key = keyof typeof en;

const dictionaries: Record<Lang, Record<Key, string>> = {
  en,
  fr: {
    overview: "Vue d’ensemble",
    screens: "Écrans opérateur",
    historian: "Tendances",
    alarms: "Alarmes",
    dataLogging: "Enregistrement de données",
    reports: "Rapports",
    recipes: "Préréglages",
    sequences: "Séquences",
    logic: "Logique",
    opc: "Connexion automate",
    tags: "Moniteur de variables",
    designer: "Éditeur d’écrans",
    activity: "Journal d’activité",
    project: "Projet",
    operations: "Exploitation",
    engineering: "Ingénierie",
    connected: "Station connectée",
    reconnecting: "Station hors ligne · nouvelle tentative…",
    offline: "Station hors ligne",
    controlRoom: "Salle de contrôle",
    systemMap: "Carte du système",
    usersRoles: "Utilisateurs et rôles",
    signInLog: "Journal des connexions",
    administration: "Administration",
    about: "À propos d’UptimeHMI",
    signOut: "Se déconnecter",
    setUpSignIn: "Configurer la connexion",
    fullscreen: "Plein écran",
    exitFullscreen: "Quitter le plein écran",
    username: "Nom d’utilisateur",
    password: "Mot de passe",
    station: "Station",
    preview: "Aperçu",
    edit: "Modifier",
  },
};

export const loadLang = (): Lang => {
  const saved = localStorage.getItem("lang") ?? "";
  return Object.hasOwn(languages, saved) ? (saved as Lang) : "en";
};
export const saveLang = (lang: Lang) => localStorage.setItem("lang", lang);
export const t = (lang: Lang, key: Key) => dictionaries[lang][key];
