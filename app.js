/**
 * AeroSky Hospitality — Client Engine
 * Handles navigation, hero load orchestration, single-active accordion,
 * form validation, and dual Email / WhatsApp lead composition.
 */

document.addEventListener('DOMContentLoaded', () => {
  /* ==========================================================================
     1. NAVIGATION & STICKY HEADER
     ========================================================================== */
  const header = document.querySelector('.site-header');
  const mobileToggle = document.getElementById('mobile-toggle');
  const mobileMenu = document.getElementById('mobile-menu');
  const navLinks = document.querySelectorAll('.nav-link, .mobile-nav-link');

  // Sticky header scroll elevation
  window.addEventListener('scroll', () => {
    if (window.scrollY > 20) {
      header.classList.add('is-scrolled');
    } else {
      header.classList.remove('is-scrolled');
    }
  }, { passive: true });

  // Mobile drawer toggle
  if (mobileToggle && mobileMenu) {
    mobileToggle.addEventListener('click', () => {
      const isOpen = mobileMenu.classList.toggle('is-open');
      mobileToggle.setAttribute('aria-expanded', isOpen ? 'true' : 'false');
    });

    // Close mobile menu on anchor click
    navLinks.forEach(link => {
      link.addEventListener('click', () => {
        if (mobileMenu.classList.contains('is-open')) {
          mobileMenu.classList.remove('is-open');
          mobileToggle.setAttribute('aria-expanded', 'false');
        }
      });
    });

    // Close on escape key
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && mobileMenu.classList.contains('is-open')) {
        mobileMenu.classList.remove('is-open');
        mobileToggle.setAttribute('aria-expanded', 'false');
        mobileToggle.focus();
      }
    });
  }

  /* ==========================================================================
     2. SERVICES ACCORDION
     Single-row active, first open by default, grid-template-rows animation
     ========================================================================== */
  const accordionItems = document.querySelectorAll('.accordion-item');

  accordionItems.forEach((item) => {
    const headerBtn = item.querySelector('.accordion-header');

    headerBtn.addEventListener('click', () => {
      const isAlreadyActive = item.classList.contains('is-active');

      // Close all accordion items
      accordionItems.forEach(otherItem => {
        otherItem.classList.remove('is-active');
        const otherBtn = otherItem.querySelector('.accordion-header');
        if (otherBtn) {
          otherBtn.setAttribute('aria-expanded', 'false');
        }
      });

      // If clicked item wasn't open, open it
      if (!isAlreadyActive) {
        item.classList.add('is-active');
        headerBtn.setAttribute('aria-expanded', 'true');
      }
    });

    // Keyboard support: Enter / Space
    headerBtn.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        headerBtn.click();
      }
    });
  });

  /* ==========================================================================
     3. ENQUIRY VALIDATION & DISPATCH
     - Name & Phone required
     - Clear error reporting without cluttering metadata
     - Dual dispatch: Pre-filled Email + WhatsApp lead composer
     ========================================================================== */
  const enquiryForm = document.getElementById('enquiry-form');
  const nameInput = document.getElementById('client-name');
  const phoneInput = document.getElementById('client-phone');
  const dateInput = document.getElementById('event-date');
  const typeSelect = document.getElementById('event-type');
  const guestSelect = document.getElementById('guest-count');
  const cityInput = document.getElementById('event-city');
  const reqInput = document.getElementById('event-requirements');

  const nameHint = document.getElementById('name-hint');
  const phoneHint = document.getElementById('phone-hint');
  const formSuccess = document.getElementById('form-success-banner');
  const waDirectBtn = document.getElementById('btn-wa-submit');

  function validateForm() {
    let isValid = true;

    // Validate Name
    const nameVal = nameInput.value.trim();
    if (nameVal.length < 2) {
      nameInput.classList.add('has-error');
      if (nameHint) {
        nameHint.textContent = 'Please enter your full name.';
        nameHint.classList.add('error');
      }
      isValid = false;
    } else {
      nameInput.classList.remove('has-error');
      if (nameHint) {
        nameHint.textContent = '';
        nameHint.classList.remove('error');
      }
    }

    // Validate Phone (at least 10 digits)
    const phoneVal = phoneInput.value.replace(/[^0-9]/g, '');
    if (phoneVal.length < 10) {
      phoneInput.classList.add('has-error');
      if (phoneHint) {
        phoneHint.textContent = 'Please provide a 10-digit mobile number.';
        phoneHint.classList.add('error');
      }
      isValid = false;
    } else {
      phoneInput.classList.remove('has-error');
      if (phoneHint) {
        phoneHint.textContent = '';
        phoneHint.classList.remove('error');
      }
    }

    return isValid;
  }

  // Live input cleanup
  if (nameInput) {
    nameInput.addEventListener('input', () => {
      if (nameInput.value.trim().length >= 2) {
        nameInput.classList.remove('has-error');
        if (nameHint) {
          nameHint.textContent = '';
          nameHint.classList.remove('error');
        }
      }
    });
  }

  if (phoneInput) {
    phoneInput.addEventListener('input', () => {
      const phoneDigits = phoneInput.value.replace(/[^0-9]/g, '');
      if (phoneDigits.length >= 10) {
        phoneInput.classList.remove('has-error');
        if (phoneHint) {
          phoneHint.textContent = '';
          phoneHint.classList.remove('error');
        }
      }
    });
  }

  // Build formatted enquiry summary
  function buildEnquiryMessage() {
    const name = nameInput.value.trim();
    const phone = phoneInput.value.trim();
    const date = dateInput.value || 'To be decided';
    const type = typeSelect.value || 'Not specified';
    const guests = guestSelect.value || 'Flexible';
    const city = cityInput.value.trim() || 'Not specified';
    const notes = reqInput.value.trim() || 'None provided';

    const text = 
`*AEROSKY HOSPITALITY — EVENT CONSULTATION BRIEF*
---------------------------------------
• Client Name: ${name}
• Contact Phone: ${phone}
• Event Type: ${type}
• Proposed Date: ${date}
• Estimated Guests: ${guests}
• Destination / City: ${city}
• Specific Requirements:
${notes}
---------------------------------------
Sent via AeroSky Hospitality`;

    return { name, phone, date, type, guests, city, notes, formattedText: text };
  }

  // Handle Email Submission (mailto composition to info.aeroskyhospitality@gmail.com)
  if (enquiryForm) {
    enquiryForm.addEventListener('submit', (e) => {
      e.preventDefault();

      if (!validateForm()) {
        const firstError = enquiryForm.querySelector('.has-error');
        if (firstError) firstError.focus();
        return;
      }

      const enquiry = buildEnquiryMessage();
      const emailRecipient = 'info.aeroskyhospitality@gmail.com';
      const emailSubject = encodeURIComponent(`Event Enquiry: ${enquiry.type} in ${enquiry.city} — ${enquiry.name}`);
      const emailBody = encodeURIComponent(enquiry.formattedText);

      // Trigger mail client
      window.location.href = `mailto:${emailRecipient}?subject=${emailSubject}&body=${emailBody}`;

      // Display helpful success confirmation
      if (formSuccess) {
        formSuccess.style.display = 'block';
        formSuccess.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  }

  // Handle WhatsApp Submission Button (9811339509)
  if (waDirectBtn) {
    waDirectBtn.addEventListener('click', (e) => {
      e.preventDefault();

      if (!validateForm()) {
        const firstError = enquiryForm.querySelector('.has-error');
        if (firstError) firstError.focus();
        return;
      }

      const enquiry = buildEnquiryMessage();
      const waNumber = '919811339509'; // Official desk number
      const waUrl = `https://wa.me/${waNumber}?text=${encodeURIComponent(enquiry.formattedText)}`;

      // Open WhatsApp web or app
      window.open(waUrl, '_blank', 'noopener,noreferrer');

      if (formSuccess) {
        formSuccess.style.display = 'block';
        formSuccess.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      }
    });
  }
});
