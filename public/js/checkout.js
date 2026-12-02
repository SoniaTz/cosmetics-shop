let selectedShippingMethod = null;
let appliedCoupon = null;
let appliedDiscount = 0;

document.addEventListener('DOMContentLoaded', async () => {
  // Load shipping methods
  await loadShippingMethods();
  await loadAppliedCoupon();

  // Display order summary
  displayCheckoutSummary();

  // Load saved delivery info if user is logged in
  await loadSavedDeliveryInfo();

  // Form submission
  document.getElementById('checkout-form').addEventListener('submit', handleCheckout);
});

async function loadAppliedCoupon() {
  const couponCode = localStorage.getItem('appliedCoupon');
  if (!couponCode) return;

  try {
    const response = await fetch('/api/validate-coupon', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: couponCode })
    });
    if (!response.ok) {
      localStorage.removeItem('appliedCoupon');
      return;
    }
    const { coupon } = await response.json();
    appliedCoupon = coupon;
    appliedDiscount = coupon.discount_type === 'percentage'
      ? cart.getTotal() * (Number(coupon.discount_value) / 100)
      : Math.min(Number(coupon.discount_value), cart.getTotal());
  } catch (error) {
    console.error('Unable to load coupon:', error);
  }
}

async function loadSavedDeliveryInfo() {
  const userToken = localStorage.getItem('userToken');
  
  if (!userToken) {
    return; // Not logged in, leave form empty
  }
  
  try {
    // Decode token to get email
    const decoded = atob(userToken);
    const email = decoded.split(':')[0];
    
    // Fetch user data
    const userResponse = await fetch('/api/user/by-email', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email })
    });
    
    if (userResponse.ok) {
      const user = await userResponse.json();
      
      // Pre-fill the form with saved delivery information
      if (user.address || user.city || user.postal_code || user.country || user.phone) {
        document.getElementById('email').value = user.email || '';
        document.getElementById('phone').value = user.phone || '';
        document.getElementById('address').value = user.address || '';
        document.getElementById('city').value = user.city || '';
        document.getElementById('postalCode').value = user.postal_code || '';
        document.getElementById('country').value = user.country || '';
        
        // Show saved info indicator
        const savedInfoDiv = document.createElement('div');
        savedInfoDiv.id = 'saved-info-notice';
        savedInfoDiv.className = 'saved-info-notice';
        savedInfoDiv.innerHTML = '<i class="fa-solid fa-info-circle"></i> Delivery information loaded from your profile. <a href="/profile" onclick="return false;" id="edit-saved-info">Edit in Profile</a>';
        
        // Add the notice after the form legend
        const legend = document.querySelector('#checkout-form fieldset:nth-of-type(2) legend');
        if (legend) {
          legend.after(savedInfoDiv);
        }
        
        // Add click handler to the edit link
        document.getElementById('edit-saved-info').addEventListener('click', (e) => {
          e.preventDefault();
          window.location.href = '/profile';
        });
      }
    }
  } catch (error) {
    console.error('Error loading saved delivery info:', error);
  }
}

async function loadShippingMethods() {
  try {
    const response = await fetch('/api/shipping-methods');
    let methods = await response.json();

    // Limit to only 3 shipping methods
    methods = methods.slice(0, 3);

    const optionsDiv = document.getElementById('shipping-options');
    optionsDiv.innerHTML = methods.map(method => `
      <label class="shipping-option">
        <input type="radio" name="shipping-method" value="${method.id}" required>
        <span>${method.name} - €${method.price.toFixed(2)}</span>
      </label>
    `).join('');

    document.querySelectorAll('input[name="shipping-method"]').forEach(radio => {
      radio.addEventListener('change', () => {
        selectedShippingMethod = radio.value;
        updateCheckoutSummary();
      });
    });

    // Select first method by default
    if (methods.length > 0) {
      document.querySelector('input[name="shipping-method"]').checked = true;
      selectedShippingMethod = methods[0].id;
    }
  } catch (error) {
    console.error('Error loading shipping methods:', error);
  }
}

function displayCheckoutSummary() {
  const itemsDiv = document.getElementById('checkout-items');
  itemsDiv.innerHTML = cart.items.map(item => `
    <div class="checkout-item">
      <span>${currentLanguage === 'en' ? item.name_en : item.name_el} x${item.quantity}</span>
      <span>€${(item.price * item.quantity).toFixed(2)}</span>
    </div>
  `).join('');

  updateCheckoutSummary();
}

function updateCheckoutSummary() {
  const subtotal = cart.getTotal();
  document.getElementById('checkout-subtotal').textContent = `€${subtotal.toFixed(2)}`;

  let shippingCost = 5;
  if (selectedShippingMethod) {
    fetch(`/api/shipping-methods`)
      .then(r => r.json())
      .then(methods => {
        const method = methods.find(m => m.id == selectedShippingMethod);
        if (method) {
          shippingCost = method.price;
          document.getElementById('checkout-shipping').textContent = `€${shippingCost.toFixed(2)}`;
          updateTotal(subtotal, shippingCost);
        }
      });
  }
}

function updateTotal(subtotal, shippingCost) {
  const total = subtotal - appliedDiscount + shippingCost;
  document.getElementById('checkout-total').textContent = `€${total.toFixed(2)}`;
}

async function handleCheckout(e) {
  e.preventDefault();
  const submitButton = e.currentTarget.querySelector('button[type="submit"]');
  const paymentError = document.getElementById('card-errors');

  if (cart.items.length === 0) {
    alert(t('empty_cart'));
    return;
  }

  if (!selectedShippingMethod) {
    alert('Please select a shipping method');
    return;
  }

  // Create Stripe checkout session
  try {
    submitButton.disabled = true;
    submitButton.classList.add('is-loading');
    submitButton.textContent = currentLanguage === 'el' ? 'Μετάβαση στην ασφαλή πληρωμή…' : 'Opening secure payment…';
    if (paymentError) paymentError.textContent = '';

    const couponCode = localStorage.getItem('appliedCoupon');
    const response = await fetch('/api/create-checkout-session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        items: cart.items,
        couponCode: couponCode,
        shippingMethod: selectedShippingMethod,
        email: document.getElementById('email').value,
        language: currentLanguage
      })
    });

    const result = await response.json();
    if (!response.ok) {
      throw new Error(result.error || 'Unable to start checkout');
    }
    if (!result.url) {
      throw new Error('Secure checkout URL was not returned');
    }
    
    // Save checkout data to localStorage
    localStorage.setItem('checkoutData', JSON.stringify({
      email: document.getElementById('email').value,
      firstName: document.getElementById('firstName').value,
      lastName: document.getElementById('lastName').value,
      address: document.getElementById('address').value,
      city: document.getElementById('city').value,
      postalCode: document.getElementById('postalCode').value,
      country: document.getElementById('country').value,
      phone: document.getElementById('phone').value,
      shippingMethod: selectedShippingMethod
    }));

    // Stripe Checkout is hosted by Stripe; no publishable key is exposed here.
    window.location.assign(result.url);
  } catch (error) {
    console.error('Checkout error:', error);
    if (paymentError) paymentError.textContent = error.message;
    submitButton.disabled = false;
    submitButton.classList.remove('is-loading');
    submitButton.textContent = currentLanguage === 'el' ? 'Μετάβαση στην πληρωμή' : 'Continue to secure payment';
  }
}
