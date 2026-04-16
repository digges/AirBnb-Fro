/* =============================================
   STAYEASE — APP.JS
   ============================================= */

const BASE_URL = 'https://demo1-deployment.onrender.com/api/v1';

// ============ STATE ============
let authToken = localStorage.getItem('token') || null;
let currentUser = JSON.parse(localStorage.getItem('user') || 'null');
let adminHotels = [];
let selectedHotelForBooking = null;
let selectedRoomForBooking = null;

// ✅ Global booking dates
let bookingCheckIn = null;
let bookingCheckOut = null;
let bookingRooms = 1;

// ============ INIT ============
document.addEventListener('DOMContentLoaded', () => {
  setTodayDates();
  updateNavUI();
  handlePaymentRedirect();
  showPage('home');
});

function setTodayDates() {
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const dayAfter = new Date(today);
  dayAfter.setDate(dayAfter.getDate() + 2);

  const fmt = d => d.toISOString().split('T')[0];
  document.getElementById('searchCheckIn').value = fmt(tomorrow);
  document.getElementById('searchCheckOut').value = fmt(dayAfter);
}

// ============ API HELPER ============
async function api(method, path, body = null, auth = false) {
  const headers = { 'Content-Type': 'application/json' };
  if (auth && authToken) headers['Authorization'] = `Bearer ${authToken}`;

  const options = { method, headers };
  if (body) options.body = JSON.stringify(body);

  try {
    const res = await fetch(`${BASE_URL}${path}`, options);
    const text = await res.text();
    const data = text ? JSON.parse(text) : {};

    if (!res.ok) {
      const msg = data?.error?.message || data?.message || 'Something went wrong';
      throw new Error(msg);
    }
    return data;
  } catch (err) {
    throw err;
  }
}

// ============ TOAST ============
function showToast(message, type = 'default') {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.className = `toast toast-${type} show`;
  setTimeout(() => { toast.className = 'toast'; }, 3500);
}

// ============ MODAL ============
function openModal(content) {
  document.getElementById('modalContent').innerHTML = content;
  document.getElementById('modalOverlay').classList.add('open');
}

function closeModal() {
  document.getElementById('modalOverlay').classList.remove('open');
}

// ============ PAGE NAVIGATION ============
function showPage(name) {
  document.querySelectorAll('.page').forEach(p => p.classList.remove('active'));
  const page = document.getElementById(`page-${name}`);
  if (page) {
    page.classList.add('active');
    window.scrollTo(0, 0);
  }

  if (name === 'profile') loadProfile();
  if (name === 'bookings') loadMyBookings();
  if (name === 'guests') loadMyGuests();
  if (name === 'admin') loadAdminPage();
}

function requireAuth(page) {
  if (!authToken) {
    showToast('Please login first', 'error');
    showPage('login');
    return;
  }
  showPage(page);
}

// ============ NAV UI ============
function updateNavUI() {
  const navAuth = document.getElementById('navAuth');
  const navUser = document.getElementById('navUser');
  const adminNav = document.getElementById('adminNav');
  const adminMenuLink = document.getElementById('adminMenuLink');

  if (authToken && currentUser) {
    navAuth.style.display = 'none';
    navUser.style.display = 'block';

    const initials = (currentUser.name || currentUser.email || 'U').charAt(0).toUpperCase();
    document.getElementById('userAvatar').textContent = initials;
    document.getElementById('userMenuName').textContent = currentUser.name || currentUser.email || 'User';

    const isAdmin = currentUser.roles?.some(r => r.includes('HOTEL_MANAGER'));
    if (isAdmin) {
      adminNav.style.display = 'block';
      if (adminMenuLink) adminMenuLink.style.display = 'block';
    }
  } else {
    navAuth.style.display = 'flex';
    navUser.style.display = 'none';
    adminNav.style.display = 'none';
  }
}

function toggleUserMenu() {
  document.getElementById('userMenu').classList.toggle('open');
}

document.addEventListener('click', (e) => {
  const userMenu = document.getElementById('userMenu');
  const userAvatar = document.getElementById('userAvatar');
  if (userMenu && !userMenu.contains(e.target) && !userAvatar.contains(e.target)) {
    userMenu.classList.remove('open');
  }
});

// ============ PAYMENT REDIRECT ============
function handlePaymentRedirect() {
  const urlParams = new URLSearchParams(window.location.search);
  const sessionId = urlParams.get('session_id');
  const bookingId = urlParams.get('booking_id');
  const canceled = urlParams.get('canceled');

  window.history.replaceState({}, document.title, window.location.pathname);

  if (sessionId && bookingId) {
    verifyPaymentStatus(bookingId);
  } else if (canceled && bookingId) {
    showToast('Payment cancelled. Try again from My Bookings.', 'error');
    if (authToken) showPage('bookings');
  }
}

async function verifyPaymentStatus(bookingId) {
  showToast('Verifying payment...', 'default');

  try {
    let confirmed = false;
    for (let i = 0; i < 5; i++) {
      await new Promise(r => setTimeout(r, 2000));
      const data = await api('GET', `/bookings/${bookingId}/status`, null, true);
      const status = data?.data;
      if (status === 'CONFIRMED') {
        confirmed = true;
        break;
      }
    }

    if (confirmed) {
      showToast('Payment successful! Booking confirmed! 🎉', 'success');
    } else {
      showToast('Payment received. Booking will confirm shortly.', 'default');
    }
  } catch (err) {
    showToast('Could not verify payment. Check My Bookings.', 'error');
  }

  showPage('bookings');
  setTimeout(() => loadMyBookings(), 500);
}

// ============ AUTH ============
async function handleLogin(e) {
  e.preventDefault();
  const btn = document.getElementById('loginBtn');
  btn.disabled = true;
  btn.textContent = 'Signing in...';

  try {
    const data = await api('POST', '/auth/login', {
      email: document.getElementById('loginEmail').value,
      password: document.getElementById('loginPassword').value
    });

    authToken = data.data?.accessToken;
    localStorage.setItem('token', authToken);

    await fetchAndStoreProfile();
    updateNavUI();
    showToast('Welcome back!', 'success');
    showPage('home');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Sign In';
  }
}

async function handleSignup(e) {
  e.preventDefault();
  const btn = document.getElementById('signupBtn');
  btn.disabled = true;
  btn.textContent = 'Creating account...';

  try {
    await api('POST', '/auth/signup', {
      name: document.getElementById('signupName').value,
      email: document.getElementById('signupEmail').value,
      password: document.getElementById('signupPassword').value
    });

    showToast('Account created! Please login.', 'success');
    showPage('login');
  } catch (err) {
    showToast(err.message, 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = 'Create Account';
  }
}

async function fetchAndStoreProfile() {
  try {
    const data = await api('GET', '/users/profile', null, true);
    currentUser = data.data;
    localStorage.setItem('user', JSON.stringify(currentUser));
  } catch (err) {
    console.error('Could not fetch profile:', err);
  }
}

function logout() {
  authToken = null;
  currentUser = null;
  localStorage.removeItem('token');
  localStorage.removeItem('user');
  updateNavUI();
  showToast('Logged out successfully');
  showPage('home');
}

// ============ HOTEL SEARCH ============
async function searchHotels() {
  const city = document.getElementById('searchCity').value.trim();
  const checkIn = document.getElementById('searchCheckIn').value;
  const checkOut = document.getElementById('searchCheckOut').value;
  const rooms = document.getElementById('searchRooms').value;

  if (!city) { showToast('Please enter a city', 'error'); return; }
  if (!checkIn || !checkOut) { showToast('Please select dates', 'error'); return; }

  const grid = document.getElementById('hotelGrid');
  const section = document.getElementById('resultsSection');
  section.style.display = 'block';
  grid.innerHTML = '<div class="loading">Searching hotels...</div>';

  try {
    const data = await api('POST', '/hotels/search', {
      city,
      startDate: checkIn,
      endDate: checkOut,
      roomsCount: parseInt(rooms),
      page: 0,
      size: 10
    });

    const hotels = data.data?.content || data.data || [];
    document.getElementById('resultsTitle').textContent = `Hotels in ${city}`;
    document.getElementById('resultsCount').textContent = `${hotels.length} found`;

    if (hotels.length === 0) {
      grid.innerHTML = `
        <div class="empty-state">
          <span class="empty-icon">🏨</span>
          <h3>No hotels found</h3>
          <p>Try a different city or dates</p>
        </div>`;
      return;
    }

    grid.innerHTML = hotels.map(h => renderHotelCard(h, checkIn, checkOut, rooms)).join('');
    section.scrollIntoView({ behavior: 'smooth', block: 'start' });
  } catch (err) {
    grid.innerHTML = `<div class="empty-state"><span class="empty-icon">⚠</span><h3>${err.message}</h3></div>`;
  }
}

function renderHotelCard(h, checkIn, checkOut, rooms) {
  const hotel = h.hotel;
  const price = h.price;

  const amenities = (hotel.amenities || []).slice(0, 3).map(a =>
    `<span class="amenity-tag">${a}</span>`
  ).join('');

  return `
    <div class="hotel-card" onclick="showHotelDetail(${hotel.id}, '${checkIn}', '${checkOut}', ${rooms})">
      <div class="hotel-card-image">
        🏨
        <span class="hotel-status-badge">Available</span>
      </div>
      <div class="hotel-card-body">
        <div class="hotel-card-city">${hotel.city || ''}</div>
        <div class="hotel-card-name">${hotel.name}</div>
        <div class="hotel-card-address">${hotel.contactInfo?.address || 'Address not available'}</div>
        <div class="hotel-card-amenities">${amenities}</div>
        <div class="hotel-card-footer">
          <div class="hotel-card-price">From ₹${price?.toFixed(0) || 'N/A'}</div>
          <button class="btn btn-primary btn-sm">Book Now →</button>
        </div>
      </div>
    </div>`;
}

// ============ HOTEL DETAIL ============
async function showHotelDetail(hotelId, checkIn, checkOut, rooms) {

  // ✅ Ensure checkIn is never today — minimum is tomorrow
  const today = new Date().toISOString().split('T')[0];
  if (checkIn <= today) {
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const dayAfter = new Date();
    dayAfter.setDate(dayAfter.getDate() + 2);
    checkIn = tomorrow.toISOString().split('T')[0];
    checkOut = dayAfter.toISOString().split('T')[0];
  }

  // ✅ Store dates globally
  bookingCheckIn = checkIn;
  bookingCheckOut = checkOut;
  bookingRooms = rooms;

  showPage('hotel');
  const container = document.getElementById('hotelDetailContainer');
  container.innerHTML = '<div class="loading">Loading hotel details...</div>';

  try {
    const data = await api('GET', `/hotels/${hotelId}/info`);
    const hotelInfo = data.data;
    const hotel = hotelInfo.hotel;
    selectedHotelForBooking = hotel;

    const amenities = (hotel.amenities || []).map(a =>
      `<span class="amenity-tag">${a}</span>`).join('');

    container.innerHTML = `
      <div class="hotel-detail">
        <button class="btn btn-ghost btn-sm" onclick="showPage('home')" style="margin-bottom:20px">← Back</button>
        <div class="hotel-detail-header">
          <div class="hotel-detail-eyebrow">${hotel.city || 'Hotel'}</div>
          <h1 class="hotel-detail-name">${hotel.name}</h1>
          <div class="hotel-detail-meta">
            <span>📍 ${hotel.contactInfo?.address || 'Location not available'}</span>
            ${hotel.contactInfo?.email ? `<span>✉ ${hotel.contactInfo.email}</span>` : ''}
            ${hotel.contactInfo?.phoneNumber ? `<span>📞 ${hotel.contactInfo.phoneNumber}</span>` : ''}
          </div>
          <div class="hotel-card-amenities">${amenities}</div>
        </div>
        <div class="hotel-detail-image">🏨</div>
        <div class="hotel-detail-grid">
          <div class="rooms-section">
            <h2>Available Rooms</h2>
            <div id="roomsList"></div>
          </div>
          <div class="booking-sidebar">
            <h3>Your Stay</h3>
            <div style="font-size:13px; color:var(--text2); margin-bottom:16px;">
              <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
                <span>Check In</span><strong>${checkIn}</strong>
              </div>
              <div style="display:flex; justify-content:space-between; margin-bottom:8px;">
                <span>Check Out</span><strong>${checkOut}</strong>
              </div>
              <div style="display:flex; justify-content:space-between;">
                <span>Rooms</span><strong>${rooms}</strong>
              </div>
            </div>
            <div id="selectedRoomInfo" style="display:none; padding:16px; background:var(--bg2); border-radius:8px; margin-bottom:16px; border:1px solid var(--border);">
              <div style="font-size:12px; color:var(--muted); margin-bottom:4px;">Selected Room</div>
              <div id="selectedRoomName" style="font-weight:600;"></div>
              <div id="selectedRoomPrice" style="margin-top:4px;"></div>
            </div>
            <button class="btn btn-primary btn-full" id="bookNowBtn" onclick="initiateBooking()" disabled>
              Select a Room
            </button>
            <p style="font-size:11px; color:var(--muted); text-align:center; margin-top:12px;">Free cancellation available</p>
          </div>
        </div>
      </div>`;

    const roomsList = document.getElementById('roomsList');
    const roomsData = hotelInfo.rooms || [];

    // ✅ Deduplicate rooms by id, keep lowest price
    const uniqueRooms = Object.values(
      roomsData.reduce((acc, room) => {
        if (!acc[room.id] || room.basePrice < acc[room.id].basePrice) {
          acc[room.id] = room;
        }
        return acc;
      }, {})
    );

    if (uniqueRooms.length === 0) {
      roomsList.innerHTML = `<div class="empty-state">
        <span class="empty-icon">🛏</span>
        <h3>No rooms available</h3>
      </div>`;
    } else {
      roomsList.innerHTML = uniqueRooms.map(room => `
        <div class="room-card" id="room-${room.id}"
          onclick="selectRoom(${JSON.stringify(room).replace(/"/g, '&quot;')})">
          <div>
            <div class="room-type">${room.type}</div>
            <div class="room-details">
              <span>👥 Capacity: ${room.capacity}</span>
              <span>🛏 ${room.totalCount} available</span>
            </div>
            <div class="hotel-card-amenities">
              ${(room.amenities || []).map(a =>
                `<span class="amenity-tag">${a}</span>`).join('')}
            </div>
          </div>
          <div style="text-align:right">
            <div class="room-price">₹${room.basePrice}<small>/night</small></div>
            <button class="btn btn-secondary btn-sm">Select</button>
          </div>
        </div>`
      ).join('');
    }
  } catch (err) {
    container.innerHTML = `<div class="empty-state">
      <span class="empty-icon">⚠</span>
      <h3>${err.message}</h3>
    </div>`;
  }
}

// ============ SELECT ROOM ============
function selectRoom(room) {
  document.querySelectorAll('.room-card').forEach(el => {
    el.style.borderColor = '';
  });

  selectedRoomForBooking = room;

  const el = document.getElementById(`room-${room.id}`);
  if (el) el.style.borderColor = 'var(--accent)';

  // ✅ Use global booking dates
  const checkIn = new Date(bookingCheckIn);
  const checkOut = new Date(bookingCheckOut);
  const numberOfNights = Math.ceil((checkOut - checkIn) / (1000 * 60 * 60 * 24));
  const totalPrice = room.basePrice * numberOfNights;

  document.getElementById('selectedRoomInfo').style.display = 'block';
  document.getElementById('selectedRoomName').textContent = room.type;
  document.getElementById('selectedRoomPrice').innerHTML = `
    <div style="font-size:13px; color:var(--muted); margin-bottom:2px;">
      ₹${room.basePrice}/night × ${numberOfNights} night${numberOfNights > 1 ? 's' : ''}
    </div>
    <div style="font-size:20px; font-weight:700; color:var(--accent);">
      ₹${totalPrice.toFixed(2)} total
    </div>
  `;

  const btn = document.getElementById('bookNowBtn');
  btn.disabled = false;
  btn.textContent = `Book ${room.type} →`;
}

// ============ INITIATE BOOKING ============
async function initiateBooking() {
  if (!authToken) {
    showToast('Please login to book', 'error');
    showPage('login');
    return;
  }

  if (!selectedRoomForBooking || !selectedHotelForBooking) {
    showToast('Please select a room', 'error');
    return;
  }

  if (!bookingCheckIn || !bookingCheckOut) {
    showToast('Invalid dates', 'error');
    return;
  }

  const btn = document.getElementById('bookNowBtn');
  btn.disabled = true;
  btn.textContent = 'Booking...';

  const payload = {
    hotelId: selectedHotelForBooking.id,
    roomId: selectedRoomForBooking.id,
    checkInDate: bookingCheckIn,
    checkOutDate: bookingCheckOut,
    roomsCount: parseInt(bookingRooms)
  };

  console.log('Booking payload:', payload);

  try {
    const data = await api('POST', '/bookings/init', payload, true);
    const booking = data.data;
    showToast('Booking initiated successfully!', 'success');

    openModal(`
      <h3>🎉 Booking Initiated!</h3>
      <div style="margin:20px 0; padding:20px; background:var(--bg2); border-radius:12px; border:1px solid var(--border);">
        <div style="display:flex; justify-content:space-between; margin-bottom:10px;">
          <span style="color:var(--muted)">Booking ID</span>
          <strong style="font-family:'DM Mono',monospace">#${booking.id}</strong>
        </div>
        <div style="display:flex; justify-content:space-between; margin-bottom:10px;">
          <span style="color:var(--muted)">Hotel</span>
          <strong>${selectedHotelForBooking.name}</strong>
        </div>
        <div style="display:flex; justify-content:space-between; margin-bottom:10px;">
          <span style="color:var(--muted)">Room</span>
          <strong>${selectedRoomForBooking.type}</strong>
        </div>
        <div style="display:flex; justify-content:space-between; margin-bottom:10px;">
          <span style="color:var(--muted)">Check In</span>
          <strong>${bookingCheckIn}</strong>
        </div>
        <div style="display:flex; justify-content:space-between; margin-bottom:10px;">
          <span style="color:var(--muted)">Check Out</span>
          <strong>${bookingCheckOut}</strong>
        </div>
        <div style="display:flex; justify-content:space-between;">
          <span style="color:var(--muted)">Amount</span>
          <strong>₹${booking.amount || 'N/A'}</strong>
        </div>
      </div>
      <div style="display:flex; gap:10px;">
        <button class="btn btn-secondary" onclick="closeModal()">Close</button>
        <button class="btn btn-primary" onclick="closeModal(); payForBooking(${booking.id})">Pay Now →</button>
        <button class="btn btn-ghost" onclick="closeModal(); showPage('bookings')">My Bookings</button>
      </div>
    `);
  } catch (err) {
    showToast(err.message, 'error');
    btn.disabled = false;
    btn.textContent = `Book ${selectedRoomForBooking.type} →`;
  }
}

// ============ PAYMENT ============
async function payForBooking(bookingId) {
  try {
    showToast('Redirecting to payment...', 'default');
    const data = await api('POST', `/bookings/${bookingId}/payments`, {}, true);
    const sessionUrl = data.data?.sessionUrl;
    if (sessionUrl) {
      window.location.href = sessionUrl;
    } else {
      showToast('Could not get payment URL', 'error');
    }
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ============ PROFILE ============
async function loadProfile() {
  if (!authToken) return;

  try {
    const data = await api('GET', '/users/profile', null, true);
    const user = data.data;
    currentUser = user;
    localStorage.setItem('user', JSON.stringify(currentUser));

    const initials = (user.name || user.email || 'U').charAt(0).toUpperCase();
    document.getElementById('profileAvatar').textContent = initials;
    document.getElementById('profileName').textContent = user.name || 'No name set';
    document.getElementById('profileEmail').textContent = user.email;

    document.getElementById('editName').value = user.name || '';
    document.getElementById('editGender').value = user.gender || '';
    document.getElementById('editDob').value = user.dateOfBirth || '';

    const roles = user.roles || [];
    document.getElementById('profileRoles').innerHTML = roles.map(r =>
      `<span class="role-badge">${r}</span>`
    ).join('');
  } catch (err) {
    showToast('Could not load profile', 'error');
  }
}

async function updateProfile(e) {
  e.preventDefault();
  try {
    await api('PATCH', '/users/profile', {
      name: document.getElementById('editName').value,
      gender: document.getElementById('editGender').value || null,
      dateOfBirth: document.getElementById('editDob').value || null
    }, true);

    showToast('Profile updated!', 'success');
    await fetchAndStoreProfile();
    updateNavUI();
    loadProfile();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ============ BOOKINGS ============
async function loadMyBookings() {
  if (!authToken) return;
  const list = document.getElementById('bookingsList');
  list.innerHTML = '<div class="loading">Loading bookings...</div>';

  try {
    const data = await api('GET', '/users/myBookings', null, true);
    const bookings = data.data || [];

    if (bookings.length === 0) {
      list.innerHTML = `
        <div class="empty-state">
          <span class="empty-icon">📋</span>
          <h3>No bookings yet</h3>
          <p>Start exploring hotels and make your first booking!</p>
          <button class="btn btn-primary" style="margin-top:16px"
            onclick="showPage('home')">Explore Hotels</button>
        </div>`;
      return;
    }

    list.innerHTML = bookings.map(b => renderBookingCard(b)).join('');
  } catch (err) {
    list.innerHTML = `<div class="empty-state">
      <span class="empty-icon">⚠</span>
      <h3>${err.message}</h3>
    </div>`;
  }
}

function renderBookingCard(booking) {
  const status = booking.bookingStatus || booking.status || 'UNKNOWN';
  const nights = booking.checkInDate && booking.checkOutDate
    ? Math.round((new Date(booking.checkOutDate) - new Date(booking.checkInDate)) / 86400000)
    : 0;

  return `
    <div class="booking-card">
      <div>
        <div class="booking-hotel">Booking #${booking.id}</div>
        <div class="booking-meta">
          <span class="booking-meta-item">📅 ${booking.checkInDate} → ${booking.checkOutDate}</span>
          <span class="booking-meta-item">🌙 ${nights} night(s)</span>
          <span class="booking-meta-item">🏠 ${booking.roomsCount || 1} room(s)</span>
          ${booking.amount ? `<span class="booking-meta-item">💰 ₹${booking.amount}</span>` : ''}
        </div>
      </div>
      <div class="booking-actions">
        <span class="booking-status status-${status}">${status.replace(/_/g, ' ')}</span>
        <div style="display:flex; gap:6px; margin-top:8px; flex-wrap:wrap;">
          ${status === 'RESERVED' || status === 'GUESTS_ADDED' ? `
            <button class="btn btn-sm btn-primary"
              onclick="payForBooking(${booking.id})">Pay Now</button>
          ` : ''}
          ${status === 'RESERVED' ? `
            <button class="btn btn-sm btn-secondary"
              onclick="showAddGuestsToBookingModal(${booking.id})">+ Add Guests</button>
          ` : ''}
          ${status === 'PAYMENTS_PENDING' ? `
            <button class="btn btn-sm btn-primary"
              onclick="verifyPaymentStatus(${booking.id})">Check Payment</button>
          ` : ''}
          ${status !== 'CANCELLED' && status !== 'CONFIRMED' && status !== 'EXPIRED' ? `
            <button class="btn btn-sm btn-danger"
              onclick="cancelBooking(${booking.id})">Cancel</button>
          ` : ''}
          ${status === 'CONFIRMED' ? `
            <button class="btn btn-sm btn-danger"
              onclick="cancelBooking(${booking.id})">Cancel & Refund</button>
          ` : ''}
          <button class="btn btn-sm btn-ghost"
            onclick="checkBookingStatus(${booking.id})">Status</button>
        </div>
      </div>
    </div>`;
}

async function checkBookingStatus(bookingId) {
  try {
    const data = await api('GET', `/bookings/${bookingId}/status`, null, true);
    showToast(`Status: ${data?.data || 'Unknown'}`, 'default');
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function cancelBooking(bookingId) {
  if (!confirm('Are you sure you want to cancel this booking?')) return;
  try {
    await api('POST', `/bookings/${bookingId}/cancel`, {}, true);
    showToast('Booking cancelled', 'success');
    loadMyBookings();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function showAddGuestsToBookingModal(bookingId) {
  try {
    const data = await api('GET', '/users/guests', null, true);
    const guests = data.data || [];

    if (guests.length === 0) {
      openModal(`
        <h3>Add Guests</h3>
        <p style="color:var(--muted); margin:16px 0;">You have no guests yet.</p>
        <div class="modal-actions">
          <button class="btn btn-ghost" onclick="closeModal()">Close</button>
          <button class="btn btn-primary"
            onclick="closeModal(); showPage('guests')">Add Guests First</button>
        </div>`);
      return;
    }

    openModal(`
      <h3>Add Guests to Booking #${bookingId}</h3>
      <p style="color:var(--muted); font-size:13px; margin-bottom:16px;">
        Select guests to add:
      </p>
      <div style="display:flex; flex-direction:column; gap:10px; margin-bottom:20px;">
        ${guests.map(g => `
          <label style="display:flex; align-items:center; gap:12px; padding:12px;
                        background:var(--bg2); border-radius:8px;
                        border:1px solid var(--border); cursor:pointer;">
            <input type="checkbox" name="guestCheck" value="${g.id}"
                   data-id="${g.id}" data-name="${g.name}"
                   data-gender="${g.gender || ''}" data-age="${g.age || ''}"
                   style="width:16px; height:16px; accent-color:var(--accent)"/>
            <div>
              <div style="font-weight:600; font-size:14px;">${g.name}</div>
              <div style="font-size:12px; color:var(--muted)">
                ${g.gender || ''} ${g.age ? '· Age ' + g.age : ''}
              </div>
            </div>
          </label>`).join('')}
      </div>
      <div class="modal-actions">
        <button class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button class="btn btn-primary"
          onclick="submitGuestsToBooking(${bookingId})">Add Selected Guests</button>
      </div>`);
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function submitGuestsToBooking(bookingId) {
  const checked = document.querySelectorAll('input[name="guestCheck"]:checked');

  if (checked.length === 0) {
    showToast('Please select at least one guest', 'error');
    return;
  }

  const guestDTOs = Array.from(checked).map(el => ({
    id: parseInt(el.dataset.id),
    name: el.dataset.name,
    gender: el.dataset.gender,
    age: el.dataset.age ? parseInt(el.dataset.age) : null
  }));

  try {
    await api('POST', `/bookings/${bookingId}/addGuests`, guestDTOs, true);
    closeModal();
    showToast('Guests added to booking!', 'success');
    loadMyBookings();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ============ GUESTS ============
async function loadMyGuests() {
  if (!authToken) return;
  const list = document.getElementById('guestsList');
  list.innerHTML = '<div class="loading">Loading guests...</div>';

  try {
    const data = await api('GET', '/users/guests', null, true);
    const guests = data.data || [];

    if (guests.length === 0) {
      list.innerHTML = `
        <div class="empty-state">
          <span class="empty-icon">👥</span>
          <h3>No guests added</h3>
          <p>Add guests to use them in bookings</p>
        </div>`;
      return;
    }

    list.innerHTML = guests.map(g => `
      <div class="guest-card">
        <div class="guest-avatar">${(g.name || 'G').charAt(0)}</div>
        <div class="guest-name">${g.name}</div>
        <div class="guest-meta">${g.gender || ''} ${g.age ? '· Age ' + g.age : ''}</div>
        <div class="guest-actions">
          <button class="btn btn-sm btn-secondary"
            onclick="showEditGuestModal(${JSON.stringify(g).replace(/"/g, '&quot;')})">Edit</button>
          <button class="btn btn-sm btn-danger"
            onclick="deleteGuest(${g.id})">Delete</button>
        </div>
      </div>`
    ).join('');
  } catch (err) {
    list.innerHTML = `<div class="empty-state">
      <span class="empty-icon">⚠</span><h3>${err.message}</h3>
    </div>`;
  }
}

function showAddGuestModal() {
  openModal(`
    <h3>Add New Guest</h3>
    <form onsubmit="addGuest(event)">
      <div class="form-group">
        <label>Full Name</label>
        <input type="text" id="guestName" placeholder="Guest name" required />
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Gender</label>
          <select id="guestGender">
            <option value="MALE">Male</option>
            <option value="FEMALE">Female</option>
          </select>
        </div>
        <div class="form-group">
          <label>Age</label>
          <input type="number" id="guestAge" placeholder="Age" min="1" max="120" />
        </div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Add Guest</button>
      </div>
    </form>`);
}

function showEditGuestModal(guest) {
  openModal(`
    <h3>Edit Guest</h3>
    <form onsubmit="updateGuest(event, ${guest.id})">
      <div class="form-group">
        <label>Full Name</label>
        <input type="text" id="editGuestName" value="${guest.name}" required />
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Gender</label>
          <select id="editGuestGender">
            <option value="MALE" ${guest.gender === 'MALE' ? 'selected' : ''}>Male</option>
            <option value="FEMALE" ${guest.gender === 'FEMALE' ? 'selected' : ''}>Female</option>
          </select>
        </div>
        <div class="form-group">
          <label>Age</label>
          <input type="number" id="editGuestAge"
            value="${guest.age || ''}" min="1" max="120" />
        </div>
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Update Guest</button>
      </div>
    </form>`);
}

async function addGuest(e) {
  e.preventDefault();
  try {
    await api('POST', '/users/guests', {
      name: document.getElementById('guestName').value,
      gender: document.getElementById('guestGender').value,
      age: parseInt(document.getElementById('guestAge').value) || null
    }, true);

    closeModal();
    showToast('Guest added!', 'success');
    loadMyGuests();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function updateGuest(e, guestId) {
  e.preventDefault();
  try {
    await api('PUT', `/users/guests/${guestId}`, {
      name: document.getElementById('editGuestName').value,
      gender: document.getElementById('editGuestGender').value,
      age: parseInt(document.getElementById('editGuestAge').value) || null
    }, true);

    closeModal();
    showToast('Guest updated!', 'success');
    loadMyGuests();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteGuest(guestId) {
  if (!confirm('Delete this guest?')) return;
  try {
    await api('DELETE', `/users/guests/${guestId}`, null, true);
    showToast('Guest removed', 'success');
    loadMyGuests();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ============ ADMIN ============
async function loadAdminPage() {
  if (!authToken) return;
  await loadAdminHotels();
  populateHotelSelects();
}

async function loadAdminHotels() {
  const list = document.getElementById('adminHotelsList');
  if (!list) return;

  try {
    const data = await api('GET', '/admin/hotels', null, true);
    adminHotels = data.data || [];

    if (adminHotels.length === 0) {
      list.innerHTML = `<div class="empty-state">
        <span class="empty-icon">🏨</span>
        <h3>No hotels yet</h3><p>Create your first hotel</p>
      </div>`;
      return;
    }

    list.innerHTML = `
      <table class="admin-table">
        <thead>
          <tr><th>ID</th><th>Name</th><th>City</th><th>Status</th><th>Actions</th></tr>
        </thead>
        <tbody>
          ${adminHotels.map(h => `
            <tr>
              <td style="font-family:'DM Mono',monospace; color:var(--muted)">#${h.id}</td>
              <td><span class="hotel-name">${h.name}</span></td>
              <td>${h.city || '—'}</td>
              <td><span class="active-badge active-${h.active}">
                ${h.active ? 'Active' : 'Inactive'}</span></td>
              <td>
                <div class="table-actions">
                  ${!h.active ? `
                    <button class="btn btn-sm btn-success"
                      onclick="activateHotel(${h.id})">Activate</button>` : ''}
                  <button class="btn btn-sm btn-secondary"
                    onclick="showEditHotelModal(${JSON.stringify(h).replace(/"/g, '&quot;')})">Edit</button>
                  <button class="btn btn-sm btn-danger"
                    onclick="deleteHotel(${h.id})">Delete</button>
                </div>
              </td>
            </tr>`).join('')}
        </tbody>
      </table>`;
  } catch (err) {
    list.innerHTML = `<div class="empty-state">
      <span class="empty-icon">⚠</span><h3>${err.message}</h3>
    </div>`;
  }
}

function populateHotelSelects() {
  ['roomsHotelSelect', 'reportsHotelSelect'].forEach(id => {
    const sel = document.getElementById(id);
    if (!sel) return;
    sel.innerHTML = '<option value="">Select Hotel</option>' +
      adminHotels.map(h => `<option value="${h.id}">${h.name}</option>`).join('');
  });
}

function switchAdminTab(name, btn) {
  document.querySelectorAll('.admin-tab-content').forEach(el => el.classList.remove('active'));
  document.querySelectorAll('.tab-btn').forEach(el => el.classList.remove('active'));
  document.getElementById(`adminTab-${name}`).classList.add('active');
  btn.classList.add('active');

  if (name === 'rooms') populateHotelSelects();
  if (name === 'reports') populateHotelSelects();
}

function showCreateHotelModal() {
  openModal(`
    <h3>Create New Hotel</h3>
    <form onsubmit="createHotel(event)">
      <div class="form-group">
        <label>Hotel Name</label>
        <input type="text" id="newHotelName" placeholder="Grand Palace Hotel" required />
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>City</label>
          <input type="text" id="newHotelCity" placeholder="Mumbai" required />
        </div>
        <div class="form-group">
          <label>Address</label>
          <input type="text" id="newHotelAddress" placeholder="123 Main St" />
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Email</label>
          <input type="email" id="newHotelEmail" placeholder="hotel@example.com" />
        </div>
        <div class="form-group">
          <label>Phone</label>
          <input type="text" id="newHotelPhone" placeholder="+91 9876543210" />
        </div>
      </div>
      <div class="form-group">
        <label>Amenities (comma separated)</label>
        <input type="text" id="newHotelAmenities" placeholder="WIFI, POOL, GYM, PARKING" />
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Create Hotel</button>
      </div>
    </form>`);
}

async function createHotel(e) {
  e.preventDefault();
  const amenities = document.getElementById('newHotelAmenities').value
    .split(',').map(a => a.trim()).filter(Boolean);

  try {
    await api('POST', '/admin/hotels', {
      name: document.getElementById('newHotelName').value,
      city: document.getElementById('newHotelCity').value,
      amenities,
      contactInfo: {
        address: document.getElementById('newHotelAddress').value,
        email: document.getElementById('newHotelEmail').value,
        phoneNumber: document.getElementById('newHotelPhone').value
      }
    }, true);

    closeModal();
    showToast('Hotel created!', 'success');
    loadAdminHotels();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

function showEditHotelModal(hotel) {
  openModal(`
    <h3>Edit Hotel</h3>
    <form onsubmit="updateHotel(event, ${hotel.id})">
      <div class="form-group">
        <label>Hotel Name</label>
        <input type="text" id="editHotelName" value="${hotel.name}" required />
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>City</label>
          <input type="text" id="editHotelCity" value="${hotel.city || ''}" />
        </div>
        <div class="form-group">
          <label>Address</label>
          <input type="text" id="editHotelAddress"
            value="${hotel.contactInfo?.address || ''}" />
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Email</label>
          <input type="email" id="editHotelEmail"
            value="${hotel.contactInfo?.email || ''}" />
        </div>
        <div class="form-group">
          <label>Phone</label>
          <input type="text" id="editHotelPhone"
            value="${hotel.contactInfo?.phoneNumber || ''}" />
        </div>
      </div>
      <div class="form-group">
        <label>Amenities (comma separated)</label>
        <input type="text" id="editHotelAmenities"
          value="${(hotel.amenities || []).join(', ')}" />
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Update Hotel</button>
      </div>
    </form>`);
}

async function updateHotel(e, hotelId) {
  e.preventDefault();
  const amenities = document.getElementById('editHotelAmenities').value
    .split(',').map(a => a.trim()).filter(Boolean);

  try {
    await api('PUT', `/admin/hotels/${hotelId}`, {
      name: document.getElementById('editHotelName').value,
      city: document.getElementById('editHotelCity').value,
      amenities,
      contactInfo: {
        address: document.getElementById('editHotelAddress').value,
        email: document.getElementById('editHotelEmail').value,
        phoneNumber: document.getElementById('editHotelPhone').value
      }
    }, true);

    closeModal();
    showToast('Hotel updated!', 'success');
    loadAdminHotels();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function activateHotel(hotelId) {
  try {
    await api('PATCH', `/admin/hotels/${hotelId}/activate`, {}, true);
    showToast('Hotel activated!', 'success');
    loadAdminHotels();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteHotel(hotelId) {
  if (!confirm('Delete this hotel? This cannot be undone.')) return;
  try {
    await api('DELETE', `/admin/hotels/${hotelId}`, null, true);
    showToast('Hotel deleted', 'success');
    loadAdminHotels();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ============ ADMIN ROOMS ============
async function loadAdminRooms() {
  const hotelId = document.getElementById('roomsHotelSelect').value;
  const list = document.getElementById('adminRoomsList');
  if (!hotelId) { list.innerHTML = ''; return; }

  list.innerHTML = '<div class="loading">Loading rooms...</div>';

  try {
    const data = await api('GET', `/admin/hotels/${hotelId}/rooms`, null, true);
    const rooms = data.data || [];

    if (rooms.length === 0) {
      list.innerHTML = `<div class="empty-state">
        <span class="empty-icon">🛏</span><h3>No rooms yet</h3>
      </div>`;
      return;
    }

    list.innerHTML = `
      <table class="admin-table">
        <thead>
          <tr>
            <th>ID</th><th>Type</th><th>Price</th>
            <th>Capacity</th><th>Count</th><th>Actions</th>
          </tr>
        </thead>
        <tbody>
          ${rooms.map(r => `
            <tr>
              <td style="font-family:'DM Mono',monospace; color:var(--muted)">#${r.id}</td>
              <td><span class="hotel-name">${r.type}</span></td>
              <td>₹${r.basePrice}</td>
              <td>${r.capacity}</td>
              <td>${r.totalCount}</td>
              <td>
                <div class="table-actions">
                  <button class="btn btn-sm btn-danger"
                    onclick="deleteRoom(${hotelId}, ${r.id})">Delete</button>
                </div>
              </td>
            </tr>`).join('')}
        </tbody>
      </table>`;
  } catch (err) {
    list.innerHTML = `<div class="empty-state"><h3>${err.message}</h3></div>`;
  }
}

function showCreateRoomModal() {
  const hotelId = document.getElementById('roomsHotelSelect').value;
  if (!hotelId) { showToast('Please select a hotel first', 'error'); return; }

  openModal(`
    <h3>Create New Room</h3>
    <form onsubmit="createRoom(event, ${hotelId})">
      <div class="form-row">
        <div class="form-group">
          <label>Room Type</label>
          <input type="text" id="newRoomType" placeholder="DELUXE" required />
        </div>
        <div class="form-group">
          <label>Base Price (₹)</label>
          <input type="number" id="newRoomPrice" placeholder="2500" required />
        </div>
      </div>
      <div class="form-row">
        <div class="form-group">
          <label>Capacity</label>
          <input type="number" id="newRoomCapacity" placeholder="2" value="2" required />
        </div>
        <div class="form-group">
          <label>Total Count</label>
          <input type="number" id="newRoomCount" placeholder="5" value="5" required />
        </div>
      </div>
      <div class="form-group">
        <label>Amenities (comma separated)</label>
        <input type="text" id="newRoomAmenities" placeholder="AC, TV, MINIBAR" />
      </div>
      <div class="modal-actions">
        <button type="button" class="btn btn-ghost" onclick="closeModal()">Cancel</button>
        <button type="submit" class="btn btn-primary">Create Room</button>
      </div>
    </form>`);
}

async function createRoom(e, hotelId) {
  e.preventDefault();
  const amenities = document.getElementById('newRoomAmenities').value
    .split(',').map(a => a.trim()).filter(Boolean);

  try {
    await api('POST', `/admin/hotels/${hotelId}/rooms`, {
      type: document.getElementById('newRoomType').value,
      basePrice: parseFloat(document.getElementById('newRoomPrice').value),
      capacity: parseInt(document.getElementById('newRoomCapacity').value),
      totalCount: parseInt(document.getElementById('newRoomCount').value),
      amenities
    }, true);

    closeModal();
    showToast('Room created!', 'success');
    loadAdminRooms();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

async function deleteRoom(hotelId, roomId) {
  if (!confirm('Delete this room?')) return;
  try {
    await api('DELETE', `/admin/hotels/${hotelId}/rooms/${roomId}`, null, true);
    showToast('Room deleted', 'success');
    loadAdminRooms();
  } catch (err) {
    showToast(err.message, 'error');
  }
}

// ============ ADMIN INVENTORY ============
async function loadInventory() {
  const roomId = document.getElementById('inventoryRoomId').value;
  if (!roomId) { showToast('Enter a Room ID', 'error'); return; }

  const container = document.getElementById('inventoryData');
  container.innerHTML = '<div class="loading">Loading inventory...</div>';

  try {
    const data = await api('GET', `/admin/inventory/rooms/${roomId}`, null, true);
    const inventory = data.data || [];

    if (!inventory.length) {
      container.innerHTML = '<div class="empty-state"><h3>No inventory data</h3></div>';
      return;
    }

    container.innerHTML = `
      <div class="inventory-grid">
        ${inventory.map(item => {
          const available = (item.totalCount || 0)
            - (item.bookedCount || 0)
            - (item.reservedCount || 0);
          return `
            <div class="inventory-item">
              <div class="inventory-date">${item.date}</div>
              <div class="inventory-available">${available}</div>
              <div class="inventory-total">of ${item.totalCount} available</div>
              <div style="font-size:11px; color:var(--muted); margin-top:4px;">
                ₹${item.price}
              </div>
              <div style="font-size:10px; color:var(--muted);">
                Booked: ${item.bookedCount || 0}
              </div>
            </div>`;
        }).join('')}
      </div>`;
  } catch (err) {
    container.innerHTML = `<div class="empty-state"><h3>${err.message}</h3></div>`;
  }
}

// ============ ADMIN REPORTS ============
async function loadReports() {
  const hotelId = document.getElementById('reportsHotelSelect').value;
  if (!hotelId) { showToast('Please select a hotel', 'error'); return; }

  const container = document.getElementById('reportsData');
  container.innerHTML = '<div class="loading">Loading reports...</div>';

  try {
    // ✅ FIXED: use tomorrow as endDate to include today's bookings
    const today = new Date();
    const tomorrow = new Date(today);
    tomorrow.setDate(tomorrow.getDate() + 1);
    const endDate = tomorrow.toISOString().split('T')[0];
    const startDate = '2020-01-01';

    const reportUrl = `/admin/hotels/${hotelId}/report?startDate=${startDate}&endDate=${endDate}`;

    const [reportData, bookingsData] = await Promise.allSettled([
      api('GET', reportUrl, null, true),
      api('GET', `/admin/hotels/${hotelId}/bookings`, null, true)
    ]);

    let report = reportData.value?.data || reportData.value;
    const bookings = bookingsData.status === 'fulfilled'
      ? (bookingsData.value?.data || []) : [];

    if (!report) {
      container.innerHTML = '<div class="empty-state"><h3>No report data</h3></div>';
      return;
    }

    container.innerHTML = `
      <div class="report-grid">
        <div class="report-stat">
          <div class="report-stat-label">Confirmed Bookings</div>
          <div class="report-stat-value">${report.totalConfirmedBookings || 0}</div>
        </div>
        <div class="report-stat">
          <div class="report-stat-label">Total Revenue</div>
          <div class="report-stat-value">₹${report.totalRevenue || 0}</div>
        </div>
        <div class="report-stat">
          <div class="report-stat-label">Avg Revenue</div>
          <div class="report-stat-value">₹${report.avgRevenue || 0}</div>
        </div>
      </div>
      <h3 style="margin:20px 0 16px;">Recent Bookings</h3>
      ${bookings.length ? `
        <table class="admin-table">
          <thead>
            <tr>
              <th>ID</th><th>Check In</th><th>Check Out</th>
              <th>Status</th><th>Amount</th>
            </tr>
          </thead>
          <tbody>
            ${bookings.map(b => `
              <tr>
                <td style="font-family:'DM Mono',monospace; color:var(--muted)">#${b.id}</td>
                <td>${b.checkInDate}</td>
                <td>${b.checkOutDate}</td>
                <td><span class="booking-status status-${b.bookingStatus}">
                  ${b.bookingStatus}</span></td>
                <td>₹${b.amount || '—'}</td>
              </tr>`).join('')}
          </tbody>
        </table>` :
        '<div class="empty-state"><h3>No bookings</h3></div>'}`;
  } catch (err) {
    container.innerHTML = `<div class="empty-state"><h3>Error: ${err.message}</h3></div>`;
  }
}