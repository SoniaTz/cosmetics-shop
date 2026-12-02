document.addEventListener('DOMContentLoaded', async () => {
  const params = new URLSearchParams(window.location.search);
  const sessionId = params.get('session_id');
  const statusMessage = document.querySelector('.success-message > p');
  const statusHeading = document.querySelector('.success-message h1');
  const statusIcon = document.querySelector('.success-icon');
  const isGreek = document.documentElement.lang === 'el';

  if (!sessionId) {
    showPaymentError(isGreek ? 'Δεν βρέθηκε ασφαλής συνεδρία πληρωμής.' : 'No secure payment session was found.');
    return;
  }

  const checkoutData = JSON.parse(localStorage.getItem('checkoutData') || '{}');
  if (statusMessage) statusMessage.textContent = isGreek ? 'Επιβεβαιώνουμε την πληρωμή σας…' : 'Confirming your secure payment…';

  try {
    const response = await fetch('/api/process-payment', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sessionId, ...checkoutData })
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || 'Unable to confirm payment');

    document.getElementById('order-id').textContent = result.orderId;
    if (statusHeading) statusHeading.textContent = isGreek ? 'Η παραγγελία ολοκληρώθηκε' : 'Order confirmed';
    if (statusMessage) statusMessage.textContent = isGreek ? 'Η πληρωμή σας επιβεβαιώθηκε με ασφάλεια.' : 'Your payment was securely confirmed.';

    cart.clear();
    localStorage.removeItem('checkoutData');
    localStorage.removeItem('appliedCoupon');
  } catch (error) {
    console.error('Payment processing error:', error);
    showPaymentError(error.message);
  }

  function showPaymentError(message) {
    if (statusIcon) {
      statusIcon.textContent = '!';
      statusIcon.classList.add('payment-error-icon');
    }
    if (statusHeading) statusHeading.textContent = isGreek ? 'Η επιβεβαίωση εκκρεμεί' : 'Confirmation pending';
    if (statusMessage) statusMessage.textContent = message;
  }
});
