let currentLanguage = localStorage.getItem('language') || 'en';
let translations = {};

async function loadLanguage(lang) {
  try {
    const response = await fetch(`/lang/${lang}.json`);
    translations = await response.json();
    currentLanguage = lang;
    localStorage.setItem('language', lang);
    applyTranslations();
  } catch (error) {
    console.error('Error loading language:', error);
  }
}

function applyTranslations() {
  // Handle title tag specially
  const titleElement = document.querySelector('title[data-translate]');
  if (titleElement) {
    const key = titleElement.getAttribute('data-translate');
    if (translations[key]) {
      document.title = translations[key];
    }
  }
  
  document.querySelectorAll('[data-translate]').forEach(element => {
    const key = element.getAttribute('data-translate');
    if (translations[key]) {
      // Special case for cart link to preserve the icon
      if (key === 'cart') {
        // Find the text node after the icon
        const icon = element.querySelector('i');
        if (icon) {
          // Remove existing text nodes
          let nextSibling = icon.nextSibling;
          while (nextSibling) {
            if (nextSibling.nodeType === 3) { // Text node
              element.removeChild(nextSibling);
              nextSibling = icon.nextSibling;
            } else {
              break;
            }
          }
        }
      } else {
        element.textContent = translations[key];
      }
    }
  });

  document.querySelectorAll('[data-translate]').forEach(element => {
    const key = element.getAttribute('data-translate');
    if (translations[key] && element.tagName === 'INPUT' && element.type === 'text') {
      element.placeholder = translations[key];
    }
  });

  document.documentElement.lang = currentLanguage;
}

function t(key) {
  return translations[key] || key;
}

// Initialize on page load
document.addEventListener('DOMContentLoaded', async () => {
  await loadLanguage(currentLanguage);

  // Set language selector
  const languageSelect = document.getElementById('language-select');
  if (languageSelect) {
    languageSelect.value = currentLanguage;
    languageSelect.addEventListener('change', (e) => {
      loadLanguage(e.target.value);
    });
  }
  
  // Update current language display
  const currentLangSpan = document.getElementById('current-lang');
  if (currentLangSpan) {
    currentLangSpan.textContent = currentLanguage.toUpperCase();
  }
});

// Global function for language dropdown
window.changeLanguage = async function(lang) {
  await loadLanguage(lang);
  const currentLangSpan = document.getElementById('current-lang');
  if (currentLangSpan) {
    currentLangSpan.textContent = lang.toUpperCase();
  }
};

// Switch language while staying on the same page (with ID if applicable)
window.switchLanguage = async function(lang) {
  localStorage.setItem('language', lang);

  let currentPath = window.location.pathname.replace(/\/+$/, '') || '/';

  // Normalize direct static-file URLs to the clean routes used by Express.
  const fileName = currentPath.split('/').pop();
  if (fileName && fileName.endsWith('.html')) {
    if (fileName === 'index.html' || fileName === 'index-el.html') {
      currentPath = fileName === 'index-el.html' ? '/el' : '/';
    } else if (fileName.endsWith('-el.html')) {
      currentPath = `/el/${fileName.slice(0, -8)}`;
    } else {
      currentPath = `/${fileName.slice(0, -5)}`;
    }
  }

  let newPath;
  if (lang === 'el') {
    newPath = currentPath === '/'
      ? '/el'
      : (currentPath === '/el' || currentPath.startsWith('/el/') ? currentPath : `/el${currentPath}`);
  } else {
    newPath = currentPath === '/el'
      ? '/'
      : (currentPath.startsWith('/el/') ? currentPath.slice(3) : currentPath);
  }

  window.location.href = `${newPath}${window.location.search}${window.location.hash}`;
};
