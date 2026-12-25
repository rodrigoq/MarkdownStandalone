import project from '../package.json';

// Componentes que se muestran en "Acerca de", con el enlace a su licencia.
// Los textos completos de todos van dentro del ejecutable (THIRD-PARTY-NOTICES.txt).
export const version = project.version;

export const licenses = [
    ['Markdown Standalone', 'MIT', `${project.homepage}/blob/main/LICENSE`],
    ['Markdown Live Preview', 'MIT', 'https://github.com/tanabe/markdown-live-preview/blob/main/LICENSE'],
    ['Storehouse-js', 'MIT', 'https://github.com/tanabe/Storehouse-js/blob/master/LICENSE'],
    ['Monaco Editor', 'MIT', 'https://github.com/microsoft/monaco-editor/blob/main/LICENSE.txt'],
    ['marked', 'MIT', 'https://github.com/markedjs/marked/blob/master/LICENSE'],
    ['Mermaid', 'MIT', 'https://github.com/mermaid-js/mermaid/blob/develop/LICENSE'],
    ['DOMPurify', 'Apache-2.0 / MPL-2.0', 'https://github.com/cure53/DOMPurify/blob/main/LICENSE'],
    ['github-markdown-css', 'MIT', 'https://github.com/sindresorhus/github-markdown-css/blob/main/license'],
    ['Microsoft Edge WebView2 SDK', 'BSD-3-Clause', 'https://www.nuget.org/packages/Microsoft.Web.WebView2/1.0.4443.33/License']
];
