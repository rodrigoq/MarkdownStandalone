// Textos de la interfaz. El ejecutable elige el idioma y lo informa en /nls.js,
// que también carga la traducción del editor Monaco.
const files = import.meta.glob('../i18n/*.json', { eager: true, import: 'default' });

export const languages = Object.fromEntries(Object.entries(files)
    .map(([path, texts]) => [path.match(/([\w-]+)\.json$/)[1], texts]));

let current = languages[window.__LANGUAGE__] ? window.__LANGUAGE__ : 'en';

export const getLanguage = () => current;

export const setLanguage = (code) => {
    current = code;
    document.documentElement.lang = code;
};

export const t = (key) => languages[current][key];
