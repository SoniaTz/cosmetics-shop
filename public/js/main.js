document.addEventListener('DOMContentLoaded', async () => {
  try {
    // For static GitHub Pages: fetch from JSON file
    // For Node.js server: fetch from API
    let products = [];
    const apiUrl = '/api/products';
    const jsonUrl = '/products.json';
    
    try {
      const response = await fetch(apiUrl);
      if (response.ok) {
        products = await response.json();
      } else {
        throw new Error('API not available');
      }
    } catch (apiError) {
      // Fall back to JSON file for static deployment
      const jsonResponse = await fetch(jsonUrl);
      products = await jsonResponse.json();
    }
    
    // Function to get rating for a product
    async function getProductRating(productId) {
      try {
        const ratingResponse = await fetch(`/api/reviews/${productId}/average`);
        return await ratingResponse.json();
      } catch (e) {
        // For static mode: return default rating
        return { average: 0, count: 0 };
      }
    }
    
    // Function to generate stars HTML
    function getStarsHTML(rating) {
      const fullStars = Math.floor(rating);
      const hasHalfStar = rating % 1 >= 0.5;
      let starsHTML = '';
      
      for (let i = 0; i < 5; i++) {
        if (i < fullStars) {
          starsHTML += '<i class="fas fa-star" style="color: #f1ab13;"></i>';
        } else if (i === fullStars && hasHalfStar) {
          starsHTML += '<i class="fas fa-star-half-alt" style="color: #f1ab13;"></i>';
        } else {
          starsHTML += '<i class="far fa-star" style="color: #f1ab13;"></i>';
        }
      }
      return starsHTML;
    }
    
    // Featured Products (marked as featured in admin)
    const featuredProducts = products.filter(p => p.featured == 1).slice(0, 3);
    const featuredContainer = document.getElementById('featured-products');
    
    if (featuredContainer) {
      // Fetch ratings for all featured products
      const featuredWithRatings = await Promise.all(featuredProducts.map(async (product) => {
        const rating = await getProductRating(product.id);
        return { ...product, rating };
      }));
      
      featuredContainer.innerHTML = featuredWithRatings.length > 0 ? featuredWithRatings.map(product => {
        const hasReviews = product.rating.count > 0;
        return `
        <div class="product-card" onclick="window.location.href='/${currentLanguage === 'el' ? 'el/' : ''}product/${product.id}'">
          <div class="product-image">
            <img src="/images/${product.image}" alt="${currentLanguage === 'en' ? product.name_en : product.name_el}" onerror="this.onerror=null;this.src='/images/khiones-hero.png'">
          </div>
          <div class="product-info">
            <p class="brand">${product.brand}</p>
            <h3>${currentLanguage === 'en' ? product.name_en : product.name_el}</h3>
            <div class="price-row">
              <p class="price">€${product.price.toFixed(2)}</p>
              <button class="wishlist-btn" data-id="${product.id}" onclick="event.stopPropagation(); toggleWishlist(${product.id})">
                <i class="far fa-heart"></i>
              </button>
              <button class="add-to-cart-btn" onclick="event.stopPropagation(); addToCart(${product.id})"><i class="fas fa-shopping-bag"></i></button>
            </div>
            <div class="rating-row">
              ${hasReviews ? 
                `<div class="stars">${getStarsHTML(product.rating.average)}</div>` :
                `<span style="color: gray; font-size: 12px;">${currentLanguage === 'en' ? 'No reviews yet' : 'Δεν υπάρχουν ακόμα κριτικές'}</span>`
              }
            </div>
          </div>
        </div>
      `;
      }).join('') : '<p class="no-products">No featured products available</p>';
    }

    // New Arrivals - products marked as new arrival in admin
    const newArrivalsProducts = products.filter(p => p.new_arrival === 1).slice(0, 3);
    const newArrivalsContainer = document.getElementById('new-arrivals-products');
    
    if (newArrivalsContainer) {
      // Fetch ratings for all new arrival products
      const newArrivalsWithRatings = await Promise.all(newArrivalsProducts.map(async (product) => {
        const rating = await getProductRating(product.id);
        return { ...product, rating };
      }));
      
      newArrivalsContainer.innerHTML = newArrivalsWithRatings.length > 0 ? newArrivalsWithRatings.map(product => {
        const hasReviews = product.rating.count > 0;
        return `
        <div class="product-card" onclick="window.location.href='/${currentLanguage === 'el' ? 'el/' : ''}product/${product.id}'">
          <div class="product-image">
            <img src="/images/${product.image}" alt="${currentLanguage === 'en' ? product.name_en : product.name_el}" onerror="this.onerror=null;this.src='/images/khiones-hero.png'">
          </div>
          <div class="product-info">
            <p class="brand">${product.brand}</p>
            <h3>${currentLanguage === 'en' ? product.name_en : product.name_el}</h3>
            <div class="price-row">
              <p class="price">€${product.price.toFixed(2)}</p>
              <button class="wishlist-btn" data-id="${product.id}" onclick="event.stopPropagation(); toggleWishlist(${product.id})">
                <i class="far fa-heart"></i>
              </button>
              <button class="add-to-cart-btn" onclick="event.stopPropagation(); addToCart(${product.id})"><i class="fas fa-shopping-bag"></i></button>
            </div>
            <div class="rating-row">
              ${hasReviews ? 
                `<div class="stars">${getStarsHTML(product.rating.average)}</div>` :
                `<span style="color: gray; font-size: 12px;">${currentLanguage === 'en' ? 'No reviews yet' : 'Δεν υπάρχουν ακόμα κριτικές'}</span>`
              }
            </div>
          </div>
        </div>
      `;
      }).join('') : '<p class="no-products">No new arrivals available</p>';
    }
  } catch (error) {
    console.error('Error loading featured products:', error);
  }

  // Initialize wishlist UI after products are loaded
  if (typeof updateWishlistUI === 'function') {
    updateWishlistUI();
  }

  // Newsletter subscription
  const newsletterForm = document.getElementById('newsletter-form');
  if (newsletterForm) {
    newsletterForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const email = newsletterForm.querySelector('input[type="email"]').value;
      
      try {
        const response = await fetch('/api/newsletter', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ email })
        });
        
        if (response.ok) {
          alert(t('success_message'));
          newsletterForm.reset();
        }
      } catch (error) {
        console.error('Newsletter error:', error);
        alert(t('error_message'));
      }
    });
  }
});

// Wishlist functionality
function getWishlist() {
  return JSON.parse(localStorage.getItem('wishlist') || '[]');
}

function saveWishlist(wishlist) {
  localStorage.setItem('wishlist', JSON.stringify(wishlist));
  updateWishlistUI();
}

function updateWishlistUI() {
  const wishlist = getWishlist();
  const wishlistCount = document.getElementById('wishlist-count');
  if (wishlistCount) {
    wishlistCount.textContent = wishlist.length;
  }
  
  // Update all wishlist buttons
  document.querySelectorAll('.wishlist-btn').forEach(btn => {
    const productId = parseInt(btn.getAttribute('data-id'));
    const icon = btn.querySelector('i');
    if (wishlist.includes(productId)) {
      icon.classList.remove('far', 'fa-regular');
      icon.classList.add('fas', 'fa-solid');
    } else {
      icon.classList.remove('fas', 'fa-solid');
      icon.classList.add('far', 'fa-regular');
    }
  });
}

function toggleWishlist(productId) {
  let wishlist = getWishlist();
  const index = wishlist.indexOf(productId);
  
  if (index > -1) {
    wishlist.splice(index, 1);
  } else {
    wishlist.push(productId);
  }
  
  saveWishlist(wishlist);
  updateWishlistUI();
}

// Shared premium storefront enhancements.
// This layer intentionally preserves every existing commerce hook and only
// enriches page structure, accessibility, and presentation.
document.addEventListener('DOMContentLoaded', () => {
  const isGreek = document.documentElement.lang === 'el' || window.location.pathname.startsWith('/el');
  const copy = isGreek ? {
    announcement: 'Δωρεάν αποστολή στην Ελλάδα για αγορές άνω των €60',
    announcementLink: 'Ανακαλύψτε τη συλλογή',
    shopEyebrow: 'THE KHIONES EDIT',
    shopTitle: 'Η συλλογή',
    shopText: 'Προηγμένες φόρμουλες, αισθησιακές υφές και καθημερινά rituals επιλεγμένα για πραγματικά αποτελέσματα.',
    wishlistEyebrow: 'YOUR PRIVATE EDIT',
    wishlistTitle: 'Αγαπημένα',
    wishlistText: 'Όλα όσα ξεχωρίσατε, συγκεντρωμένα σε ένα μέρος.',
    cartEyebrow: 'YOUR RITUAL',
    cartText: 'Ελέγξτε τις επιλογές σας και ολοκληρώστε το ritual σας.',
    checkoutEyebrow: 'SECURE CHECKOUT',
    checkoutText: 'Γρήγορη, ασφαλής ολοκλήρωση με προστατευμένες πληρωμές.',
    profileEyebrow: 'MY KHIONES',
    profileText: 'Το προσωπικό σας beauty space, οι παραγγελίες και οι προτιμήσεις σας.',
    aboutEyebrow: 'OUR PHILOSOPHY',
    contactEyebrow: 'AT YOUR SERVICE',
    trustOne: 'Αυθεντικά προϊόντα',
    trustTwo: 'Ασφαλείς πληρωμές',
    trustThree: 'Αποστολή σε 24 ώρες',
    trustFour: 'Προσωπική υποστήριξη',
    newsletterTitle: 'Η ομορφιά, στο inbox σας.',
    newsletterText: 'Νέα προϊόντα, συμβουλές ειδικών και ιδιωτικές προσφορές. Μόνο όσα αξίζουν.',
    subscribe: 'Γίνετε μέλος'
  } : {
    announcement: 'Complimentary delivery in Greece on orders over €60',
    announcementLink: 'Discover the collection',
    shopEyebrow: 'THE KHIONES EDIT',
    shopTitle: 'The collection',
    shopText: 'Future-facing formulas, sensorial textures, and daily rituals selected for visible results.',
    wishlistEyebrow: 'YOUR PRIVATE EDIT',
    wishlistTitle: 'The wishlist',
    wishlistText: 'Everything that caught your eye, considered and collected in one place.',
    cartEyebrow: 'YOUR RITUAL',
    cartText: 'Review your selections and complete your ritual.',
    checkoutEyebrow: 'SECURE CHECKOUT',
    checkoutText: 'A fast, protected checkout with secure payment processing.',
    profileEyebrow: 'MY KHIONES',
    profileText: 'Your personal beauty space, orders, delivery details, and preferences.',
    aboutEyebrow: 'OUR PHILOSOPHY',
    contactEyebrow: 'AT YOUR SERVICE',
    trustOne: 'Authentic products',
    trustTwo: 'Secure payments',
    trustThree: '24-hour dispatch',
    trustFour: 'Personal guidance',
    newsletterTitle: 'Good skin, delivered.',
    newsletterText: 'New launches, expert notes, and private offers. No noise, just the good stuff.',
    subscribe: 'Join the list'
  };

  const navbarContainer = document.querySelector('.navbar .container');
  if (navbarContainer && !navbarContainer.querySelector('.brand-logo')) {
    const legacyBrand = navbarContainer.querySelector(':scope > a:first-child, :scope > .logo');
    const brand = document.createElement('a');
    brand.className = 'brand-logo';
    brand.href = isGreek ? '/el' : '/';
    brand.setAttribute('aria-label', 'Khiones Beauty home');
    brand.innerHTML = `
      <img src="/images/khiones-mark.svg" alt="">
      <span><strong>KHIONES</strong><small>BEAUTY</small></span>
    `;
    if (legacyBrand) legacyBrand.replaceWith(brand);
    else navbarContainer.prepend(brand);
  }
  upgradeHeaderIcons(isGreek);

  document.querySelectorAll('.footer-logo').forEach((footerBrand) => {
    if (footerBrand.querySelector('.brand-logo')) return;
    const description = footerBrand.querySelector('p');
    footerBrand.querySelectorAll('.logo-img, .wordmark').forEach((element) => element.remove());
    const brand = document.createElement('a');
    brand.className = 'brand-logo brand-logo-light';
    brand.href = isGreek ? '/el' : '/';
    brand.setAttribute('aria-label', 'Khiones Beauty home');
    brand.innerHTML = `
      <img src="/images/khiones-mark.svg" alt="">
      <span><strong>KHIONES</strong><small>BEAUTY</small></span>
    `;
    footerBrand.prepend(brand);
    if (!description) {
      const tagline = document.createElement('p');
      tagline.textContent = isGreek
        ? 'Προηγμένη κορεάτικη περιποίηση, επιλεγμένη στην Αθήνα.'
        : 'Advanced Korean skincare, curated in Athens.';
      footerBrand.appendChild(tagline);
    }
  });

  if (!document.querySelector('.announcement-bar') && !document.querySelector('.admin-page')) {
    const bar = document.createElement('div');
    bar.className = 'announcement-bar';
    bar.innerHTML = `<p>${copy.announcement}</p><a href="${isGreek ? '/el/products' : '/products'}">${copy.announcementLink} <i class="fa-solid fa-arrow-right"></i></a>`;
    document.body.prepend(bar);
  }

  const pageConfigs = [
    ['.products-page', copy.shopEyebrow, copy.shopTitle, copy.shopText, 'catalog'],
    ['.wishlist-page', copy.wishlistEyebrow, copy.wishlistTitle, copy.wishlistText, 'wishlist'],
    ['.cart-page', copy.cartEyebrow, null, copy.cartText, 'cart'],
    ['.checkout-page', copy.checkoutEyebrow, null, copy.checkoutText, 'checkout'],
    ['.profile-page', copy.profileEyebrow, null, copy.profileText, 'profile'],
    ['.about-page', copy.aboutEyebrow, null, '', 'about'],
    ['.contact-page', copy.contactEyebrow, null, '', 'contact']
  ];

  pageConfigs.forEach(([selector, eyebrow, title, text, type]) => {
    const page = document.querySelector(selector);
    if (!page || page.querySelector('.page-masthead')) return;
    const existingHeading = page.querySelector(':scope > h1, .profile-container > h1, .about-hero h1');
    const masthead = document.createElement('header');
    masthead.className = `page-masthead page-masthead-${type}`;
    masthead.innerHTML = `
      <span class="eyebrow">${eyebrow}</span>
      <h1>${title || (existingHeading ? existingHeading.textContent : '')}</h1>
      ${text ? `<p>${text}</p>` : ''}
    `;
    page.prepend(masthead);
    if (existingHeading) existingHeading.classList.add('visually-replaced-heading');
  });

  const productsPage = document.querySelector('.products-page');
  if (productsPage && !productsPage.querySelector('.catalog-toolbar')) {
    const toolbar = document.createElement('div');
    toolbar.className = 'catalog-toolbar';
    const search = productsPage.querySelector('.search-box-wrapper');
    const filter = productsPage.querySelector('#filter-toggle');
    const sortIcon = productsPage.querySelector('i[onclick="toggleSortOptions()"]');
    [search, filter, sortIcon].forEach(element => element && toolbar.appendChild(element));
    const section = productsPage.querySelector('.products-section');
    productsPage.insertBefore(toolbar, section);
    const searchInput = document.getElementById('search-input-top');
    if (searchInput) searchInput.setAttribute('aria-label', isGreek ? 'Αναζήτηση προϊόντων' : 'Search products');
    if (filter) filter.setAttribute('aria-label', isGreek ? 'Φίλτρα προϊόντων' : 'Product filters');
    if (sortIcon) {
      sortIcon.classList.add('sort-icon-btn');
      sortIcon.setAttribute('role', 'button');
      sortIcon.setAttribute('tabindex', '0');
      sortIcon.setAttribute('aria-label', isGreek ? 'Ταξινόμηση προϊόντων' : 'Sort products');
    }
  }

  const progressTarget = document.querySelector('.cart-page, .checkout-page');
  if (progressTarget && !progressTarget.querySelector('.checkout-progress')) {
    const active = progressTarget.classList.contains('checkout-page') ? 2 : 1;
    const labels = isGreek ? ['Καλάθι', 'Στοιχεία', 'Ολοκλήρωση'] : ['Bag', 'Details', 'Complete'];
    const progress = document.createElement('ol');
    progress.className = 'checkout-progress';
    progress.innerHTML = labels.map((label, index) => `<li class="${index < active ? 'complete' : index === active ? 'active' : ''}"><span>${index + 1}</span>${label}</li>`).join('');
    progressTarget.querySelector('.page-masthead')?.appendChild(progress);
  }

  const newsletter = document.querySelector('.newsletter');
  if (newsletter) {
    const heading = newsletter.querySelector('h2');
    const subtitle = newsletter.querySelector('.newsletter-subtitle');
    const button = newsletter.querySelector('button');
    const newsletterText = newsletter.querySelector('.newsletter-text');
    const form = newsletter.querySelector('.newsletter-form');
    const emailInput = form?.querySelector('input[type="email"]');
    if (heading) heading.textContent = copy.newsletterTitle;
    if (subtitle) subtitle.textContent = copy.newsletterText;
    if (button) button.textContent = copy.subscribe;
    if (newsletterText && !newsletterText.querySelector('.eyebrow')) {
      const eyebrow = document.createElement('span');
      eyebrow.className = 'eyebrow';
      eyebrow.textContent = isGreek ? 'THE BEAUTY DISPATCH' : 'THE BEAUTY DISPATCH';
      newsletterText.prepend(eyebrow);
    }
    if (emailInput && !emailInput.closest('.newsletter-input-wrap')) {
      const inputWrap = document.createElement('div');
      inputWrap.className = 'newsletter-input-wrap';
      inputWrap.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 6.5h18v12H3z"></path><path d="m4 8 8 6 8-6"></path></svg>';
      emailInput.parentNode.insertBefore(inputWrap, emailInput);
      inputWrap.appendChild(emailInput);
      emailInput.autocomplete = 'email';
      emailInput.setAttribute('aria-label', isGreek ? 'Διεύθυνση email' : 'Email address');
    }
    if (form && !form.querySelector('.newsletter-privacy')) {
      const privacy = document.createElement('p');
      privacy.className = 'newsletter-privacy';
      privacy.innerHTML = `<svg viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="10" width="14" height="10" rx="2"></rect><path d="M8 10V7a4 4 0 0 1 8 0v3"></path></svg><span>${isGreek ? 'Χωρίς ανεπιθύμητα μηνύματα. Διαγραφή όποτε θέλετε.' : 'No spam. Unsubscribe whenever you like.'}</span>`;
      form.appendChild(privacy);
    }
    const container = newsletter.querySelector('.container');
    if (container && !container.querySelector('.newsletter-brand-mark')) {
      const mark = document.createElement('img');
      mark.className = 'newsletter-brand-mark';
      mark.src = '/images/khiones-mark.svg';
      mark.alt = '';
      mark.loading = 'lazy';
      container.appendChild(mark);
    }
  }

  if (newsletter && !document.querySelector('.trust-rail')) {
    const trust = document.createElement('section');
    trust.className = 'trust-rail';
    trust.innerHTML = `<div class="container">
      <div><i class="fa-solid fa-certificate"></i><span>${copy.trustOne}</span></div>
      <div><i class="fa-solid fa-shield-halved"></i><span>${copy.trustTwo}</span></div>
      <div><i class="fa-solid fa-box"></i><span>${copy.trustThree}</span></div>
      <div><i class="fa-regular fa-comments"></i><span>${copy.trustFour}</span></div>
    </div>`;
    newsletter.before(trust);
  }

  document.querySelectorAll('img').forEach((image) => {
    if (!image.closest('.hero')) image.loading = 'lazy';
    image.decoding = 'async';
  });

  document.querySelectorAll('.product-card, .value-card, .contact-card, .profile-section').forEach((card) => card.classList.add('reveal-item'));
  if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-visible');
          observer.unobserve(entry.target);
        }
      });
    }, { threshold: 0.08 });
    document.querySelectorAll('.reveal-item').forEach((item) => observer.observe(item));
  } else {
    document.querySelectorAll('.reveal-item').forEach((item) => item.classList.add('is-visible'));
  }
});

function headerIcon(name) {
  const icons = {
    search: '<circle cx="11" cy="11" r="6.75"></circle><path d="m16 16 4.25 4.25"></path>',
    heart: '<path d="M20.8 5.7a5.45 5.45 0 0 0-7.7 0L12 6.8l-1.1-1.1a5.45 5.45 0 0 0-7.7 7.7L12 22l8.8-8.6a5.45 5.45 0 0 0 0-7.7Z"></path>',
    bag: '<path d="M5.5 8.5h13l1 12h-15l1-12Z"></path><path d="M9 9V6.5a3 3 0 0 1 6 0V9"></path>',
    user: '<circle cx="12" cy="8" r="3.5"></circle><path d="M5.5 20c.5-4 2.7-6 6.5-6s6 2 6.5 6"></path>',
    globe: '<circle cx="12" cy="12" r="9"></circle><path d="M3 12h18M12 3c2.4 2.5 3.5 5.5 3.5 9S14.4 18.5 12 21M12 3C9.6 5.5 8.5 8.5 8.5 12S9.6 18.5 12 21"></path>',
    chevron: '<path d="m8 10 4 4 4-4"></path>'
  };
  return `<svg class="header-svg-icon" viewBox="0 0 24 24" aria-hidden="true" focusable="false">${icons[name]}</svg>`;
}

function upgradeHeaderIcons(isGreek) {
  const menu = document.getElementById('nav-menu') || document.querySelector('.navbar .nav-menu');
  if (!menu) return;

  const wishlistLink = document.getElementById('wishlist-btn');
  const cartLink = menu.querySelector('.cart-icon-wrapper')?.closest('a');
  const accountLink = document.getElementById('account-btn');
  const languageButton = menu.querySelector('.language-btn');
  const wishlistCount = document.getElementById('wishlist-count')?.textContent || '0';
  const cartCount = document.getElementById('cart-count')?.textContent || '0';

  if (!menu.querySelector('.header-search-item')) {
    const searchItem = document.createElement('li');
    searchItem.className = 'header-utility-item header-search-item';
    searchItem.innerHTML = `<a href="${isGreek ? '/el/products' : '/products'}" class="header-icon-button" aria-label="${isGreek ? 'Αναζήτηση' : 'Search'}" data-label="${isGreek ? 'Αναζήτηση' : 'Search'}">${headerIcon('search')}</a>`;
    const target = wishlistLink?.closest('li');
    if (target) menu.insertBefore(searchItem, target);
    else menu.appendChild(searchItem);
  }

  if (wishlistLink) {
    wishlistLink.className = 'header-icon-button';
    wishlistLink.setAttribute('aria-label', isGreek ? 'Λίστα επιθυμιών' : 'Wishlist');
    wishlistLink.setAttribute('data-label', isGreek ? 'Αγαπημένα' : 'Wishlist');
    wishlistLink.innerHTML = `${headerIcon('heart')}<span class="header-count" id="wishlist-count">${wishlistCount}</span>`;
    wishlistLink.closest('li')?.classList.add('header-utility-item');
  }

  if (cartLink) {
    cartLink.className = 'header-icon-button';
    cartLink.setAttribute('aria-label', isGreek ? 'Καλάθι αγορών' : 'Shopping bag');
    cartLink.setAttribute('data-label', isGreek ? 'Καλάθι' : 'Bag');
    cartLink.innerHTML = `${headerIcon('bag')}<span class="header-count" id="cart-count">${cartCount}</span>`;
    cartLink.closest('li')?.classList.add('header-utility-item');
  }

  if (accountLink) {
    accountLink.className = 'header-icon-button';
    accountLink.setAttribute('aria-label', isGreek ? 'Λογαριασμός' : 'Account');
    accountLink.setAttribute('data-label', isGreek ? 'Λογαριασμός' : 'Account');
    accountLink.innerHTML = headerIcon('user');
    accountLink.closest('li')?.classList.add('header-utility-item');
  }

  if (languageButton) {
    const currentLanguage = languageButton.querySelector('#current-lang')?.textContent || (isGreek ? 'EL' : 'EN');
    languageButton.className = 'header-language-button';
    languageButton.setAttribute('aria-label', isGreek ? 'Επιλογή γλώσσας' : 'Choose language');
    languageButton.innerHTML = `${headerIcon('globe')}<span id="current-lang">${currentLanguage}</span>${headerIcon('chevron')}`;
    languageButton.closest('li')?.classList.add('header-utility-item');
  }

  const firstUtility = menu.querySelector('.header-utility-item');
  firstUtility?.classList.add('header-utility-start');

  const hamburger = document.getElementById('hamburger');
  if (hamburger) {
    hamburger.setAttribute('role', 'button');
    hamburger.setAttribute('tabindex', '0');
    hamburger.setAttribute('aria-label', isGreek ? 'Άνοιγμα μενού' : 'Open menu');
    hamburger.addEventListener('keydown', (event) => {
      if (event.key === 'Enter' || event.key === ' ') {
        event.preventDefault();
        hamburger.click();
      }
    });
  }
}
