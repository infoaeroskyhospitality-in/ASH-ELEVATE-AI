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
  const formSuccessDetail = document.getElementById('form-success-detail');
  const waDirectBtn = document.getElementById('btn-wa-submit');
  const emailSubmitBtn = document.getElementById('btn-email-submit');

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

  async function saveEnquiryToBackend(enquiry) {
    if (window.location.protocol === 'file:') return null;
    try {
      const res = await fetch('/api/enquiries', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: enquiry.name,
          phone: enquiry.phone,
          eventDate: dateInput.value || '',
          eventType: typeSelect.value || 'Grand Wedding Celebration',
          guestRange: guestSelect.value || '',
          city: cityInput.value.trim(),
          notes: reqInput.value.trim()
        })
      });
      if (!res.ok) return null;
      return await res.json();
    } catch {
      return null;
    }
  }

  function showEnquirySuccess(refCode, channelLabel) {
    if (!formSuccess) return;
    if (formSuccessDetail) {
      formSuccessDetail.textContent = refCode
        ? `Reference ${refCode} saved to our Catering Desk (${channelLabel}). Our senior concierge will verify date availability and connect with you shortly.`
        : `Your message details have been formatted (${channelLabel}). Our senior concierge will verify date availability and connect with you shortly.`;
    }
    formSuccess.style.display = 'block';
    formSuccess.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  // Handle Email Submission (saves to backend DB + mailto composition to info.aeroskyhospitality@gmail.com)
  if (enquiryForm) {
    enquiryForm.addEventListener('submit', async (e) => {
      e.preventDefault();

      if (!validateForm()) {
        const firstError = enquiryForm.querySelector('.has-error');
        if (firstError) firstError.focus();
        return;
      }

      if (emailSubmitBtn) emailSubmitBtn.disabled = true;
      const enquiry = buildEnquiryMessage();
      const saved = await saveEnquiryToBackend(enquiry);
      if (emailSubmitBtn) emailSubmitBtn.disabled = false;

      const emailRecipient = 'info.aeroskyhospitality@gmail.com';
      const refTag = saved?.referenceCode ? `[${saved.referenceCode}] ` : '';
      const emailSubject = encodeURIComponent(`${refTag}Event Enquiry: ${enquiry.type} in ${enquiry.city} — ${enquiry.name}`);
      const emailBody = encodeURIComponent(enquiry.formattedText);

      // Trigger mail client
      window.location.href = `mailto:${emailRecipient}?subject=${emailSubject}&body=${emailBody}`;

      showEnquirySuccess(saved?.referenceCode, 'Email Brief');
    });
  }

  // Handle WhatsApp Submission Button (saves to backend DB + WhatsApp 9811339509)
  if (waDirectBtn) {
    waDirectBtn.addEventListener('click', async (e) => {
      e.preventDefault();

      if (!validateForm()) {
        const firstError = enquiryForm.querySelector('.has-error');
        if (firstError) firstError.focus();
        return;
      }

      waDirectBtn.disabled = true;
      const enquiry = buildEnquiryMessage();
      const saved = await saveEnquiryToBackend(enquiry);
      waDirectBtn.disabled = false;

      const waNumber = '919811339509'; // Official desk number
      const waText = saved?.referenceCode
        ? `${enquiry.formattedText}\n• Ref Code: ${saved.referenceCode}`
        : enquiry.formattedText;
      const waUrl = `https://wa.me/${waNumber}?text=${encodeURIComponent(waText)}`;

      // Open WhatsApp web or app
      window.open(waUrl, '_blank', 'noopener,noreferrer');

      showEnquirySuccess(saved?.referenceCode, 'WhatsApp Desk');
    });
  }

  /* ==========================================================================
     4. SHOWCASE GALLERY & FULL-SCREEN LIGHTBOX
     - Category filtering with active pill status
     - Fullscreen lightbox modal with keyboard navigation & swipe support
     - Scroll lock and smooth transition
     ========================================================================== */
  const filterBtns = document.querySelectorAll('.gallery-filter-btn');
  const galleryCards = Array.from(document.querySelectorAll('.gallery-card'));
  const lightbox = document.getElementById('gallery-lightbox');
  const lightboxBackdrop = document.getElementById('lightbox-backdrop');
  const lightboxClose = document.getElementById('lightbox-close');
  const lightboxImg = document.getElementById('lightbox-img');
  const lightboxCounter = document.getElementById('lightbox-counter');
  const lightboxBadge = document.getElementById('lightbox-badge');
  const lightboxLocation = document.getElementById('lightbox-location');
  const lightboxTitle = document.getElementById('lightbox-title');
  const lightboxDesc = document.getElementById('lightbox-desc');
  const lightboxPrev = document.getElementById('lightbox-prev');
  const lightboxNext = document.getElementById('lightbox-next');
  const lightboxEnquireBtn = document.getElementById('lightbox-enquire-btn');

  // Extract card data objects
  const allGalleryItems = galleryCards.map((card, idx) => {
    const img = card.querySelector('.gallery-img');
    const badge = card.querySelector('.gallery-badge');
    const tag = card.querySelector('.gallery-item-tag');
    const title = card.querySelector('.gallery-item-title');
    const desc = card.querySelector('.gallery-item-desc');

    return {
      element: card,
      index: idx,
      category: card.dataset.category || 'all',
      src: img ? img.getAttribute('src') : '',
      alt: img ? img.getAttribute('alt') : '',
      badge: badge ? badge.textContent.trim() : 'Showcase',
      location: tag ? tag.textContent.trim() : 'AeroSky Showcase',
      title: title ? title.textContent.trim() : 'Event Celebration',
      desc: desc ? desc.textContent.trim() : ''
    };
  });

  let currentFilteredItems = [...allGalleryItems];
  let currentActiveIndex = 0;

  // 4a. Category Filtering
  filterBtns.forEach(btn => {
    btn.addEventListener('click', () => {
      const filter = btn.dataset.filter;

      // Update active filter pill
      filterBtns.forEach(b => {
        b.classList.remove('is-active');
        b.setAttribute('aria-selected', 'false');
      });
      btn.classList.add('is-active');
      btn.setAttribute('aria-selected', 'true');

      // Filter cards
      if (filter === 'all') {
        currentFilteredItems = [...allGalleryItems];
        galleryCards.forEach(card => card.classList.remove('is-hidden'));
      } else {
        currentFilteredItems = allGalleryItems.filter(item => item.category === filter);
        galleryCards.forEach(card => {
          if (card.dataset.category === filter) {
            card.classList.remove('is-hidden');
          } else {
            card.classList.add('is-hidden');
          }
        });
      }
    });
  });

  // 4b. Lightbox Functions
  function updateLightboxContent(index) {
    if (!currentFilteredItems.length) return;
    
    // Normalize index
    if (index < 0) index = currentFilteredItems.length - 1;
    if (index >= currentFilteredItems.length) index = 0;
    currentActiveIndex = index;

    const item = currentFilteredItems[currentActiveIndex];
    
    // Smooth fade
    if (lightboxImg) {
      lightboxImg.style.opacity = '0';
      setTimeout(() => {
        lightboxImg.src = item.src;
        lightboxImg.alt = item.alt;
        lightboxImg.style.opacity = '1';
      }, 150);
    }

    if (lightboxCounter) {
      const currentNum = String(currentActiveIndex + 1).padStart(2, '0');
      const totalNum = String(currentFilteredItems.length).padStart(2, '0');
      lightboxCounter.textContent = `${currentNum} / ${totalNum}`;
    }

    if (lightboxBadge) lightboxBadge.textContent = item.badge;
    if (lightboxLocation) lightboxLocation.textContent = item.location;
    if (lightboxTitle) lightboxTitle.textContent = item.title;
    if (lightboxDesc) lightboxDesc.textContent = item.desc;
  }

  function openLightbox(item) {
    if (!lightbox) return;
    const foundIndex = currentFilteredItems.findIndex(i => i.index === item.index);
    currentActiveIndex = foundIndex !== -1 ? foundIndex : 0;

    updateLightboxContent(currentActiveIndex);
    lightbox.removeAttribute('hidden');
    document.body.style.overflow = 'hidden';
    
    if (lightboxClose) {
      lightboxClose.focus();
    }
  }

  function closeLightbox() {
    if (!lightbox) return;
    lightbox.setAttribute('hidden', '');
    document.body.style.overflow = '';
  }

  function nextImage() {
    updateLightboxContent(currentActiveIndex + 1);
  }

  function prevImage() {
    updateLightboxContent(currentActiveIndex - 1);
  }

  // Bind card clicks
  galleryCards.forEach((card, idx) => {
    const item = allGalleryItems[idx];

    card.addEventListener('click', () => {
      openLightbox(item);
    });

    card.addEventListener('keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        openLightbox(item);
      }
    });
  });

  // Lightbox controls
  if (lightboxClose) {
    lightboxClose.addEventListener('click', closeLightbox);
  }

  if (lightboxBackdrop) {
    lightboxBackdrop.addEventListener('click', closeLightbox);
  }

  if (lightboxNext) {
    lightboxNext.addEventListener('click', (e) => {
      e.stopPropagation();
      nextImage();
    });
  }

  if (lightboxPrev) {
    lightboxPrev.addEventListener('click', (e) => {
      e.stopPropagation();
      prevImage();
    });
  }

  if (lightboxEnquireBtn) {
    lightboxEnquireBtn.addEventListener('click', () => {
      closeLightbox();
    });
  }

  // Global keyboard support for Lightbox
  document.addEventListener('keydown', (e) => {
    if (lightbox && !lightbox.hasAttribute('hidden')) {
      if (e.key === 'Escape') {
        closeLightbox();
      } else if (e.key === 'ArrowRight') {
        nextImage();
      } else if (e.key === 'ArrowLeft') {
        prevImage();
      }
    }
  });

  // Touch swipe support for mobile lightbox stage
  const stage = document.querySelector('.lightbox-stage');
  if (stage) {
    let touchStartX = 0;
    let touchEndX = 0;

    stage.addEventListener('touchstart', (e) => {
      touchStartX = e.changedTouches[0].screenX;
    }, { passive: true });

    stage.addEventListener('touchend', (e) => {
      touchEndX = e.changedTouches[0].screenX;
      handleSwipe();
    }, { passive: true });

    function handleSwipe() {
      const diff = touchEndX - touchStartX;
      if (Math.abs(diff) > 40) {
        if (diff < 0) {
          nextImage(); // Swipe left = next
        } else {
          prevImage(); // Swipe right = prev
        }
      }
    }
  }
});

