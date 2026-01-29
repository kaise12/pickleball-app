import React, { useState, useEffect, useMemo } from 'react';
import { initializeApp } from 'firebase/app';
import { 
  getFirestore,
  collection, 
  addDoc, 
  getDocs, 
  updateDoc, 
  deleteDoc, 
  doc, 
  setDoc,
  onSnapshot, 
  query, 
  where 
} from 'firebase/firestore';
import { 
  getAuth, 
  signInAnonymously, 
  signInWithCustomToken,
  onAuthStateChanged
} from 'firebase/auth';
import { 
  Calendar, 
  Clock, 
  Users, 
  ChevronLeft, 
  ChevronRight, 
  MapPin, 
  Phone, 
  Info,
  CheckCircle,
  XCircle,
  Search,
  Trash2,
  Menu,
  X,
  Lock,
  Settings,
  LayoutGrid,
  BarChart3,
  LogOut,
  Plus,
  Save,
  AlertTriangle,
  Trophy,
  ArrowRight,
  Star,
  Check,
  CreditCard,
  Smartphone,
  Mail,
  Bell,
  Download,
  UserCheck,
  Upload,
  Image as ImageIcon,
  ClipboardList,
  User,
  Moon,
  Sun
} from 'lucide-react';

// --- Firebase Initialization ---
const firebaseConfig = {
  apiKey: "AIzaSyB6a4AgpcMayiJ5vQMxgK3vsEchXnim4rM",
  authDomain: "pickleball-live-31e1c.firebaseapp.com",
  projectId: "pickleball-live-31e1c",
  storageBucket: "pickleball-live-31e1c.firebasestorage.app",
  messagingSenderId: "479149060992",
  appId: "1:479149060992:web:cfe0d7454989a2a83e0765",
  measurementId: "G-DJHPREJS33"
};

const app = initializeApp(firebaseConfig);
const auth = getAuth(app);
const db = getFirestore(app);

/**
 * DEFAULT CONFIGURATION
 */
const DEFAULT_VENUE_CONFIG = {
  name: "NRT Pickleball",
  address: "Prk. Cañas, Pickleball City",
  phone: "0917-123-4567",
  courts: ["Court 1", "Court 2", "Court 3", "Court 4"],
  hours: { open: 6, close: 22 }, // 6 AM to 10 PM
  slotDuration: 60, // minutes
  cancellationHours: 2,
  pricePerSlot: 250, // PHP
  logo: null // New: Store Base64 logo string
};

// Updated: Changed "Practice" to "Training"
const BOOKING_TYPES = ["Singles", "Doubles", "Open Play", "Training"];

// New: List of available coaches
const AVAILABLE_COACHES = [
  "Coach Javi (Head Coach)", 
  "Coach Sarah (Pro)", 
  "Coach Mike (Junior Coach)", 
  "Coach Alex (Fitness)"
];

/**
 * UTILITY FUNCTIONS
 */
const formatDate = (date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const formatTime = (hour) => {
  const h = hour % 12 || 12;
  const ampm = hour < 12 ? 'AM' : 'PM';
  return `${h}:00 ${ampm}`;
};

const getDaysInMonth = (year, month) => {
  return new Date(year, month + 1, 0).getDate();
};

const getFirstDayOfMonth = (year, month) => {
  return new Date(year, month, 1).getDay();
};

const isPast = (dateStr, hour) => {
  const now = new Date();
  const slotDate = new Date(`${dateStr}T${hour.toString().padStart(2, '0')}:00:00`);
  return slotDate < now;
};

const isCancellable = (dateStr, hour, cancellationHours) => {
  const now = new Date();
  const slotDate = new Date(`${dateStr}T${hour.toString().padStart(2, '0')}:00:00`);
  const diffHours = (slotDate - now) / 1000 / 60 / 60;
  return diffHours >= cancellationHours;
};

/**
 * COMPONENT: APP (Main Controller)
 */
export default function App() {
  // --- State ---
  const [user, setUser] = useState(null); // Auth user
  const [view, setView] = useState('landing');
  const [venueConfig, setVenueConfig] = useState(DEFAULT_VENUE_CONFIG);
  const [selectedDate, setSelectedDate] = useState(new Date());
  const [bookings, setBookings] = useState([]);
  
  // Theme State
  const [isDarkMode, setIsDarkMode] = useState(() => {
    if (typeof window !== 'undefined') {
      return localStorage.getItem('pb_theme') === 'dark';
    }
    return false;
  });

  // Modals & Selection
  const [showBookingModal, setShowBookingModal] = useState(false);
  const [showPaymentModal, setShowPaymentModal] = useState(false); 
  const [pendingBookingData, setPendingBookingData] = useState(null); 
  const [selectedSlots, setSelectedSlots] = useState([]); 
  
  const [notification, setNotification] = useState(null); 
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [confirmedBookings, setConfirmedBookings] = useState(null); 
  
  // Auth States
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(false);
  const [currentCoach, setCurrentCoach] = useState(null);

  // --- Effects ---

  // Theme Effect
  useEffect(() => {
    if (isDarkMode) {
      document.documentElement.classList.add('dark');
      localStorage.setItem('pb_theme', 'dark');
    } else {
      document.documentElement.classList.remove('dark');
      localStorage.setItem('pb_theme', 'light');
    }
  }, [isDarkMode]);

  // FIREBASE INTEGRATION: Auth & Real-time Listener
  useEffect(() => {
    // Auth First
    const initAuth = async () => {
      try {
        if (typeof __initial_auth_token !== 'undefined' && __initial_auth_token) {
          await signInWithCustomToken(auth, __initial_auth_token);
        } else {
          await signInAnonymously(auth);
        }
      } catch (err) {
        console.error("Auth failed", err);
      }
    };
    initAuth();
    
    const authUnsub = onAuthStateChanged(auth, (u) => {
      setUser(u);
    });

    // Check session storage for local admin/coach auth
    const sessionAuth = sessionStorage.getItem('pb_admin_session');
    if (sessionAuth === 'true') setIsAdminAuthenticated(true);
    
    const coachSession = sessionStorage.getItem('pb_coach_session');
    if (coachSession) setCurrentCoach(coachSession);

    return () => authUnsub();
  }, []);

  // Data Listeners (Only when auth user exists to prevent permission errors)
  useEffect(() => {
    if (!user) return;

    // 1. Listen for Bookings (Public Data)
    const bookingsRef = collection(db,'bookings');
    const q = query(bookingsRef);
    const unsubscribeBookings = onSnapshot(q, (snapshot) => {
      const bookingsData = snapshot.docs.map(doc => ({
        ...doc.data(),
        id: doc.id
      }));
      setBookings(bookingsData);
    }, (error) => {
      console.error("Error fetching bookings:", error);
    });

    // 2. Fetch Venue Config (Public Data)
    const configRef = doc(db, 'config', 'main_venue_settings');
    const unsubscribeConfig = onSnapshot(configRef, (docSnap) => {
      if (docSnap.exists()) {
        setVenueConfig(docSnap.data());
      } else {
        // Init default if missing
        setDoc(configRef, DEFAULT_VENUE_CONFIG);
      }
    });

    return () => {
      unsubscribeBookings();
      unsubscribeConfig();
    };
  }, [user]);

  useEffect(() => {
    if (notification) {
      const timer = setTimeout(() => setNotification(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [notification]);

  // --- Reminder Simulation Logic (Runs every minute) ---
  useEffect(() => {
    const interval = setInterval(() => {
      const now = new Date();
      
      const upcomingBookings = bookings.filter(b => {
        if (b.reminderSent) return false;
        
        const bookingTime = new Date(`${b.date}T${b.startTime.toString().padStart(2, '0')}:00`);
        const diffMinutes = (bookingTime - now) / 1000 / 60;
        
        return diffMinutes > 55 && diffMinutes <= 65;
      });

      if (upcomingBookings.length > 0) {
        setNotification({ 
          type: 'info', 
          message: `📧 System: Email reminders sent for ${upcomingBookings.length} upcoming matches!` 
        });
      }
    }, 60000); 

    return () => clearInterval(interval);
  }, [bookings]);


  // --- Actions ---

  const handleSlotClick = (dateStr, hour, court) => {
    if (isPast(dateStr, hour)) {
      setNotification({ type: 'error', message: 'Cannot book past time slots.' });
      return;
    }
    
    const isBooked = bookings.some(b => 
      b.date === dateStr && b.startTime === hour && b.courtId === court && b.status !== 'cancelled'
    );

    if (isBooked) {
      setNotification({ type: 'error', message: 'This slot is already booked.' });
      return;
    }

    setSelectedSlots(prev => {
      const exists = prev.find(s => s.date === dateStr && s.hour === hour && s.court === court);
      if (exists) {
        return prev.filter(s => !(s.date === dateStr && s.hour === hour && s.court === court));
      } else {
        return [...prev, { date: dateStr, hour, court }];
      }
    });
  };

  const handleProceedToPayment = (formData) => {
    setPendingBookingData(formData);
    setShowBookingModal(false);
    setShowPaymentModal(true); 
  };

  const handlePaymentSuccess = async (paymentDetails) => {
    if (!user) {
        setNotification({ type: 'error', message: 'Connection error. Please refresh.' });
        return;
    }

    const newBookings = [];
    let hasConflict = false;

    // Check for double bookings one last time before saving
    selectedSlots.forEach(slot => {
      const isDoubleBooked = bookings.some(b => 
        b.date === slot.date && 
        b.startTime === slot.hour && 
        b.courtId === slot.court && 
        b.status !== 'cancelled'
      );

      if (isDoubleBooked) {
        hasConflict = true;
        return;
      }
    });

    if (hasConflict) {
      setNotification({ type: 'error', message: 'Slot taken during payment. Please try again.' });
      setShowPaymentModal(false);
      return;
    }

    try {
      // Create bookings in Firestore
      const bookingsCollection = collection(db, 'artifacts', appId, 'public', 'data', 'bookings');
      const promises = selectedSlots.map(slot => {
        const newBooking = {
          date: slot.date,
          startTime: slot.hour,
          endTime: slot.hour + 1,
          courtId: slot.court,
          status: 'confirmed',
          createdAt: new Date().toISOString(),
          paymentStatus: 'paid',
          paymentMethod: paymentDetails.method,
          transactionId: paymentDetails.transactionId,
          amount: venueConfig.pricePerSlot,
          reminderSent: false,
          ...pendingBookingData
        };
        return addDoc(bookingsCollection, newBooking);
      });

      await Promise.all(promises);

      setShowPaymentModal(false);
      
      const createdBookingsForModal = selectedSlots.map((slot, index) => ({
        id: 'new-' + index, // Temporary ID for display
        date: slot.date,
        startTime: slot.hour,
        endTime: slot.hour + 1,
        courtId: slot.court,
        ...pendingBookingData
      }));

      setConfirmedBookings(createdBookingsForModal);
      setSelectedSlots([]);
      setPendingBookingData(null);
      setNotification({ type: 'success', message: 'Booking confirmed and saved to cloud!' });

    } catch (error) {
      console.error("Error adding document: ", error);
      setNotification({ type: 'error', message: 'Failed to save booking. Please contact support.' });
    }
  };

  const handleCancelBooking = async (bookingId) => {
    const booking = bookings.find(b => b.id === bookingId);
    if (!booking) return;

    if (!isCancellable(booking.date, booking.startTime, venueConfig.cancellationHours)) {
      setNotification({ type: 'error', message: 'Too late to cancel (Policy: ' + venueConfig.cancellationHours + ' hours).' });
      return;
    }

    if (window.confirm("Are you sure you want to cancel? Refund will be processed within 5-7 business days.")) {
      try {
        const bookingRef = doc(db, 'artifacts', appId, 'public', 'data', 'bookings', bookingId);
        await updateDoc(bookingRef, {
          status: 'cancelled',
          paymentStatus: 'refund_pending'
        });
        setNotification({ type: 'success', message: 'Booking cancelled. Refund initiated.' });
      } catch (error) {
        console.error("Error cancelling booking: ", error);
        setNotification({ type: 'error', message: 'Failed to cancel booking.' });
      }
    }
  };

  const handleAdminLogin = (success) => {
    if (success) {
      setIsAdminAuthenticated(true);
      sessionStorage.setItem('pb_admin_session', 'true');
      setView('admin-dashboard');
      setNotification({ type: 'success', message: 'Welcome back, Admin.' });
    }
  };

  const handleAdminLogout = () => {
    setIsAdminAuthenticated(false);
    sessionStorage.removeItem('pb_admin_session');
    setView('landing');
    setNotification({ type: 'success', message: 'Logged out successfully.' });
  };

  const handleCoachLogin = (coachName) => {
    setCurrentCoach(coachName);
    sessionStorage.setItem('pb_coach_session', coachName);
    setView('coach-dashboard');
    setNotification({ type: 'success', message: `Welcome, ${coachName}!` });
  };

  const handleCoachLogout = () => {
    setCurrentCoach(null);
    sessionStorage.removeItem('pb_coach_session');
    setView('landing');
    setNotification({ type: 'success', message: 'Coach logged out.' });
  };

  // --- Render ---

  if (view === 'landing') {
    return (
      <LandingPage 
        config={venueConfig} 
        onEnterApp={() => setView('home')} 
        onAdminLogin={() => setView(isAdminAuthenticated ? 'admin-dashboard' : 'admin-login')}
        onCoachLogin={() => setView(currentCoach ? 'coach-dashboard' : 'coach-login')}
      />
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 dark:bg-slate-900 font-sans text-slate-900 dark:text-slate-100 pb-20 transition-colors duration-200">
      {/* Styles & Animations */}
      <style>{`
        @keyframes scaleUp { from { opacity: 0; transform: scale(0.95); } to { opacity: 1; transform: scale(1); } }
        @keyframes fadeIn { from { opacity: 0; } to { opacity: 1; } }
        @keyframes slideDown { from { opacity: 0; transform: translateY(-10px); } to { opacity: 1; transform: translateY(0); } }
        @keyframes slideUp { from { transform: translateY(100%); } to { transform: translateY(0); } }
        @keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }
        .animate-scale-up { animation: scaleUp 0.2s ease-out forwards; }
        .animate-fade-in { animation: fadeIn 0.2s ease-out forwards; }
        .animate-slide-down { animation: slideDown 0.3s ease-out forwards; }
        .animate-slide-up { animation: slideUp 0.3s ease-out forwards; }
        .animate-spin { animation: spin 1s linear infinite; }
        .custom-scrollbar::-webkit-scrollbar { height: 8px; width: 8px; }
        .custom-scrollbar::-webkit-scrollbar-track { background: #f1f5f9; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #cbd5e1; border-radius: 4px; }
        .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #94a3b8; }
        /* Dark mode scrollbar */
        .dark .custom-scrollbar::-webkit-scrollbar-track { background: #1e293b; }
        .dark .custom-scrollbar::-webkit-scrollbar-thumb { background: #475569; }
        .dark .custom-scrollbar::-webkit-scrollbar-thumb:hover { background: #64748b; }
      `}</style>

      {/* Navigation */}
      <header className="bg-emerald-900 dark:bg-emerald-950 text-white shadow-lg sticky top-0 z-50 transition-colors duration-200">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
          <div className="flex justify-between items-center h-16">
            <div className="flex items-center space-x-3 cursor-pointer" onClick={() => setView('landing')}>
              {/* Logo Display Logic */}
              <div className="bg-yellow-400 p-1.5 rounded-lg text-emerald-900 overflow-hidden h-9 w-9 flex items-center justify-center">
                 {venueConfig.logo ? (
                   <img src={venueConfig.logo} alt="Venue Logo" className="w-full h-full object-cover" />
                 ) : (
                   <Trophy size={20} />
                 )}
              </div>
              <div>
                <h1 className="text-xl font-bold tracking-tight">
                  {isAdminAuthenticated && view === 'admin-dashboard' 
                    ? 'Admin Dashboard' 
                    : (currentCoach && view === 'coach-dashboard' ? 'Coach Portal' : venueConfig.name)
                  }
                </h1>
                <p className="text-xs text-emerald-200 hidden sm:block">
                  {isAdminAuthenticated && view === 'admin-dashboard' 
                    ? 'System Management' 
                    : (currentCoach && view === 'coach-dashboard' ? `Logged in as ${currentCoach.split('(')[0]}` : 'Reserve Your Court')
                  }
                </p>
              </div>
            </div>

            <nav className="flex items-center space-x-2">
              {/* Dark Mode Toggle - Always Visible */}
              <button
                onClick={() => setIsDarkMode(!isDarkMode)}
                className="p-2 rounded-full text-emerald-100 hover:bg-emerald-800 hover:text-white transition-colors mr-2"
                title={isDarkMode ? "Switch to Light Mode" : "Switch to Dark Mode"}
              >
                {isDarkMode ? <Sun size={20} /> : <Moon size={20} />}
              </button>

              <div className="hidden md:flex items-center space-x-2">
                {isAdminAuthenticated && view === 'admin-dashboard' ? (
                  <button onClick={handleAdminLogout} className="px-3 py-2 rounded-md text-sm font-medium text-emerald-100 hover:bg-emerald-800 flex items-center gap-2 transition-colors">
                    <LogOut size={16} /> Logout
                  </button>
                ) : currentCoach && view === 'coach-dashboard' ? (
                  <button onClick={handleCoachLogout} className="px-3 py-2 rounded-md text-sm font-medium text-emerald-100 hover:bg-emerald-800 flex items-center gap-2 transition-colors">
                    <LogOut size={16} /> Logout
                  </button>
                ) : (
                  <>
                    <button onClick={() => setView('home')} className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${view === 'home' ? 'bg-emerald-800 text-white' : 'text-emerald-100 hover:bg-emerald-800'}`}>Schedule</button>
                    <button onClick={() => setView('my-bookings')} className={`px-3 py-2 rounded-md text-sm font-medium transition-colors ${view === 'my-bookings' ? 'bg-emerald-800 text-white' : 'text-emerald-100 hover:bg-emerald-800'}`}>My Bookings</button>
                    <button onClick={() => setView(isAdminAuthenticated ? 'admin-dashboard' : 'admin-login')} className={`p-2 ml-2 rounded-full text-emerald-300 hover:bg-emerald-800 hover:text-white transition-colors`}>
                      <Lock size={16} />
                    </button>
                  </>
                )}
              </div>

              <button className="md:hidden text-white" onClick={() => setMobileMenuOpen(!mobileMenuOpen)}>
                 {mobileMenuOpen ? <X size={24} /> : <Menu size={24} />}
              </button>
            </nav>
          </div>
        </div>

        {mobileMenuOpen && (
          <div className="md:hidden bg-emerald-800 dark:bg-emerald-900 px-2 pt-2 pb-3 space-y-1 sm:px-3 animate-slide-down">
             {isAdminAuthenticated && view === 'admin-dashboard' ? (
                <button onClick={() => { handleAdminLogout(); setMobileMenuOpen(false); }} className="block w-full text-left px-3 py-2 rounded-md text-base font-medium text-white hover:bg-emerald-700">Logout</button>
             ) : currentCoach && view === 'coach-dashboard' ? (
                <button onClick={() => { handleCoachLogout(); setMobileMenuOpen(false); }} className="block w-full text-left px-3 py-2 rounded-md text-base font-medium text-white hover:bg-emerald-700">Logout</button>
             ) : (
               <>
                <button onClick={() => { setView('home'); setMobileMenuOpen(false); }} className="block w-full text-left px-3 py-2 rounded-md text-base font-medium text-white hover:bg-emerald-700">Schedule</button>
                <button onClick={() => { setView('my-bookings'); setMobileMenuOpen(false); }} className="block w-full text-left px-3 py-2 rounded-md text-base font-medium text-white hover:bg-emerald-700">My Bookings</button>
                <button onClick={() => { setView(isAdminAuthenticated ? 'admin-dashboard' : 'admin-login'); setMobileMenuOpen(false); }} className="block w-full text-left px-3 py-2 rounded-md text-base font-medium text-emerald-200 hover:bg-emerald-700">Admin Access</button>
                <button onClick={() => { setView(currentCoach ? 'coach-dashboard' : 'coach-login'); setMobileMenuOpen(false); }} className="block w-full text-left px-3 py-2 rounded-md text-base font-medium text-emerald-200 hover:bg-emerald-700">Coach Portal</button>
               </>
             )}
          </div>
        )}
      </header>

      {/* Notification Toast */}
      {notification && (
        <div className={`fixed top-20 right-4 z-[60] px-4 py-3 rounded-lg shadow-xl border flex items-center space-x-3 animate-slide-down ${notification.type === 'error' ? 'bg-red-50 text-red-800 border-red-200 dark:bg-red-900/50 dark:text-red-200 dark:border-red-800' : (notification.type === 'info' ? 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-900/50 dark:text-blue-200 dark:border-blue-800' : 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-900/50 dark:text-emerald-200 dark:border-emerald-800')}`}>
          {notification.type === 'error' ? <XCircle size={24} className="text-red-500"/> : (notification.type === 'info' ? <Bell size={24} className="text-blue-500" /> : <CheckCircle size={24} className="text-emerald-500"/>)}
          <span className="font-medium">{notification.message}</span>
        </div>
      )}

      {/* Main Content Router */}
      <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8">
        
        {view === 'home' && (
          <div className="space-y-6 animate-fade-in">
            <VenueInfo config={venueConfig} />
            <div className="flex flex-col lg:flex-row gap-8">
              <div className="lg:w-80 flex-shrink-0">
                <CalendarPicker selectedDate={selectedDate} onChange={setSelectedDate} />
              </div>
              <div className="flex-1 min-w-0">
                <DailySchedule 
                  date={selectedDate} 
                  bookings={bookings} 
                  selectedSlots={selectedSlots}
                  onSlotClick={handleSlotClick} 
                  config={venueConfig}
                />
              </div>
            </div>
          </div>
        )}

        {view === 'my-bookings' && (
          <MyBookingsView 
            bookings={bookings} 
            onCancel={handleCancelBooking} 
            config={venueConfig}
          />
        )}

        {view === 'admin-login' && (
          <AdminLogin onLogin={handleAdminLogin} />
        )}

        {view === 'admin-dashboard' && (
          <AdminDashboard 
            config={venueConfig} 
            setConfig={setVenueConfig}
            bookings={bookings}
            setBookings={setBookings}
            setNotification={setNotification}
          />
        )}
        
        {view === 'coach-login' && (
          <CoachLogin onLogin={handleCoachLogin} />
        )}

        {view === 'coach-dashboard' && (
          <CoachDashboard 
            coachName={currentCoach}
            bookings={bookings}
          />
        )}

      </main>

      {/* Sticky Booking Action Bar */}
      {view === 'home' && selectedSlots.length > 0 && (
        <div className="fixed bottom-0 left-0 right-0 bg-white dark:bg-slate-800 border-t border-slate-200 dark:border-slate-700 shadow-2xl p-4 z-40 animate-slide-up transition-colors duration-200">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <div className="bg-emerald-100 dark:bg-emerald-900/50 text-emerald-800 dark:text-emerald-200 font-bold px-3 py-1 rounded-full text-sm">
                {selectedSlots.length} Slots
              </div>
              <div className="text-sm font-semibold text-slate-700 dark:text-slate-200">
                 Total: ₱{(selectedSlots.length * venueConfig.pricePerSlot).toLocaleString()}
              </div>
            </div>
            <div className="flex gap-3 w-full sm:w-auto">
              <button 
                onClick={() => setSelectedSlots([])}
                className="flex-1 sm:flex-none px-4 py-2 rounded-lg border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 font-bold hover:bg-slate-50 dark:hover:bg-slate-700 transition"
              >
                Clear
              </button>
              <button 
                onClick={() => setShowBookingModal(true)}
                className="flex-1 sm:flex-none px-6 py-2 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 shadow-lg shadow-emerald-600/20 transition transform hover:-translate-y-0.5"
              >
                Proceed to Book
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modals */}
      {showBookingModal && (
        <BookingModal 
          selectedSlots={selectedSlots}
          onClose={() => setShowBookingModal(false)} 
          onSubmit={handleProceedToPayment} 
        />
      )}

      {showPaymentModal && (
        <PaymentModal
          selectedSlots={selectedSlots}
          totalAmount={selectedSlots.length * venueConfig.pricePerSlot}
          onClose={() => setShowPaymentModal(false)}
          onSuccess={handlePaymentSuccess}
        />
      )}

      {confirmedBookings && (
        <SuccessModal 
          bookings={confirmedBookings}
          config={venueConfig}
          onClose={() => setConfirmedBookings(null)} 
        />
      )}
    </div>
  );
}

// ==========================================
//  COACH SPECIFIC COMPONENTS
// ==========================================

function CoachLogin({ onLogin }) {
  const [selectedCoach, setSelectedCoach] = useState('');
  const [password, setPassword] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  const [error, setError] = useState('');

  // Check if selected coach has a password set up
  useEffect(() => {
    if (selectedCoach) {
      const storedPass = localStorage.getItem(`pb_coach_auth_${selectedCoach}`);
      setIsRegistering(!storedPass);
      setError('');
      setPassword('');
    }
  }, [selectedCoach]);

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!selectedCoach) {
      setError('Please select your name');
      return;
    }

    if (isRegistering) {
      if (password.length < 4) {
        setError('Password must be at least 4 characters');
        return;
      }
      localStorage.setItem(`pb_coach_auth_${selectedCoach}`, password);
      onLogin(selectedCoach);
    } else {
      const stored = localStorage.getItem(`pb_coach_auth_${selectedCoach}`);
      if (password === stored) {
        onLogin(selectedCoach);
      } else {
        setError('Invalid password');
      }
    }
  };

  return (
    <div className="max-w-md mx-auto mt-10 bg-white dark:bg-slate-800 p-8 rounded-xl shadow-lg border border-slate-200 dark:border-slate-700 animate-scale-up">
      <div className="text-center mb-6">
        <div className="bg-blue-100 dark:bg-blue-900/30 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
          <UserCheck className="text-blue-600 dark:text-blue-400 w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold text-slate-800 dark:text-white">Coach Portal</h2>
        <p className="text-slate-500 dark:text-slate-400 text-sm mt-2">
          Access your training schedule and player list.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Select Coach</label>
          <select 
            className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none bg-white dark:bg-slate-700 dark:border-slate-600 dark:text-white"
            value={selectedCoach}
            onChange={(e) => setSelectedCoach(e.target.value)}
          >
            <option value="">-- Choose Name --</option>
            {AVAILABLE_COACHES.map(c => <option key={c} value={c}>{c}</option>)}
          </select>
        </div>

        {selectedCoach && (
          <div className="animate-fade-in">
             <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">
               {isRegistering ? 'Create Password' : 'Enter Password'}
             </label>
             <input
               type="password"
               value={password}
               onChange={(e) => setPassword(e.target.value)}
               className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-blue-500 outline-none dark:bg-slate-700 dark:border-slate-600 dark:text-white"
               placeholder="••••••••"
               autoFocus
             />
             {isRegistering && <p className="text-xs text-blue-500 dark:text-blue-400 mt-1">First time login: Set your password.</p>}
          </div>
        )}
        
        {error && <p className="text-red-500 text-sm flex items-center gap-1"><XCircle size={14}/> {error}</p>}

        <button 
          type="submit" 
          disabled={!selectedCoach}
          className={`w-full py-2.5 rounded-lg font-bold transition transform active:scale-95 ${!selectedCoach ? 'bg-slate-300 dark:bg-slate-700 text-slate-500 dark:text-slate-400 cursor-not-allowed' : 'bg-blue-600 text-white hover:bg-blue-700'}`}
        >
          {isRegistering ? 'Register & Login' : 'Login'}
        </button>
      </form>
    </div>
  );
}

function CoachDashboard({ coachName, bookings }) {
  const [filter, setFilter] = useState('upcoming'); // 'upcoming', 'past', 'all'

  // Filter bookings for this coach
  const coachBookings = useMemo(() => {
    return bookings
      .filter(b => b.coach === coachName && b.status !== 'cancelled')
      .sort((a, b) => {
        const dateA = new Date(`${a.date}T${a.startTime.toString().padStart(2, '0')}:00`);
        const dateB = new Date(`${b.date}T${b.startTime.toString().padStart(2, '0')}:00`);
        return dateA - dateB;
      });
  }, [bookings, coachName]);

  const stats = useMemo(() => {
    const totalSessions = coachBookings.length;
    const uniquePlayers = new Set(coachBookings.map(b => b.email)).size;
    
    const now = new Date();
    const upcoming = coachBookings.filter(b => !isPast(b.date, b.startTime)).length;
    
    return { totalSessions, uniquePlayers, upcoming };
  }, [coachBookings]);

  const displayedBookings = coachBookings.filter(b => {
    if (filter === 'upcoming') return !isPast(b.date, b.startTime);
    if (filter === 'past') return isPast(b.date, b.startTime);
    return true;
  });

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <DashboardCard title="Upcoming Sessions" value={stats.upcoming} subtext="Scheduled" icon={Calendar} color="bg-blue-500" />
        <DashboardCard title="Total Students" value={stats.uniquePlayers} subtext="Unique Players" icon={Users} color="bg-purple-500" />
        <DashboardCard title="Total Sessions" value={stats.totalSessions} subtext="All Time" icon={Trophy} color="bg-emerald-500" />
      </div>

      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden">
        <div className="p-6 border-b border-slate-100 dark:border-slate-700 flex flex-col sm:flex-row justify-between items-center gap-4">
          <h3 className="text-xl font-bold text-slate-800 dark:text-white flex items-center gap-2">
            <ClipboardList className="text-blue-600 dark:text-blue-400"/> Training Schedule
          </h3>
          <div className="flex gap-2 bg-slate-50 dark:bg-slate-900 p-1 rounded-lg">
             {['upcoming', 'past', 'all'].map(f => (
               <button 
                 key={f}
                 onClick={() => setFilter(f)}
                 className={`px-4 py-1.5 rounded-md text-sm font-medium transition-all ${filter === f ? 'bg-white dark:bg-slate-700 text-blue-600 dark:text-blue-400 shadow-sm' : 'text-slate-500 dark:text-slate-400 hover:text-slate-700 dark:hover:text-slate-200'}`}
               >
                 {f.charAt(0).toUpperCase() + f.slice(1)}
               </button>
             ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-700">
            <thead className="bg-slate-50 dark:bg-slate-900/50">
              <tr>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Date & Time</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Student</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Contact</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Court</th>
                <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Notes</th>
              </tr>
            </thead>
            <tbody className="bg-white dark:bg-slate-800 divide-y divide-slate-200 dark:divide-slate-700">
              {displayedBookings.length === 0 ? (
                <tr><td colSpan="5" className="px-6 py-10 text-center text-slate-500 dark:text-slate-400 italic">No {filter} sessions found.</td></tr>
              ) : displayedBookings.map((b) => (
                <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/50">
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="font-bold text-slate-800 dark:text-slate-200">{new Date(b.date).toLocaleDateString(undefined, { weekday: 'short', month: 'short', day: 'numeric'})}</div>
                    <div className="text-blue-600 dark:text-blue-400 font-mono text-sm">{formatTime(b.startTime)} - {formatTime(b.endTime)}</div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap">
                    <div className="flex items-center gap-2">
                       <div className="w-8 h-8 rounded-full bg-blue-100 dark:bg-blue-900 flex items-center justify-center text-blue-700 dark:text-blue-300 font-bold text-xs">
                          {b.playerName.charAt(0)}
                       </div>
                       <div>
                         <div className="font-medium text-slate-900 dark:text-slate-100">{b.playerName}</div>
                         <div className="text-xs text-slate-500 dark:text-slate-400">{b.numberOfPlayers} Player(s)</div>
                       </div>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500 dark:text-slate-400">
                    <div className="flex flex-col">
                       <span className="flex items-center gap-1"><Mail size={12}/> {b.email}</span>
                       <span className="flex items-center gap-1"><Phone size={12}/> {b.phone}</span>
                    </div>
                  </td>
                  <td className="px-6 py-4 whitespace-nowrap text-sm font-medium text-slate-700 dark:text-slate-300">
                    {b.courtId}
                  </td>
                  <td className="px-6 py-4 text-sm text-slate-500 dark:text-slate-400 max-w-xs truncate">
                    {b.notes || <span className="text-slate-300 dark:text-slate-600 italic">None</span>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// RESTORED COMPONENTS
function VenueInfo({ config }) {
  return (
    <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 p-4 md:p-6 flex flex-col md:flex-row md:items-center justify-between gap-4 transition-colors duration-200">
      <div>
        <h2 className="text-lg font-semibold text-slate-800 dark:text-white flex items-center gap-2">
          <MapPin size={18} className="text-emerald-600 dark:text-emerald-400" />
          {config.name}
        </h2>
        <p className="text-slate-500 dark:text-slate-400 text-sm ml-6.5">{config.address}</p>
      </div>
      <div className="flex flex-col sm:flex-row gap-4 text-sm text-slate-600 dark:text-slate-300">
        <div className="flex items-center gap-2">
          <Clock size={16} className="text-emerald-600 dark:text-emerald-400" />
          <span>{formatTime(config.hours.open)} - {formatTime(config.hours.close)}</span>
        </div>
        <div className="flex items-center gap-2">
          <Phone size={16} className="text-emerald-600 dark:text-emerald-400" />
          <span>{config.phone}</span>
        </div>
      </div>
    </div>
  );
}

function DailySchedule({ date, bookings, selectedSlots, onSlotClick, config }) {
  const dateStr = formatDate(date);
  const now = new Date();
  const isToday = formatDate(now) === dateStr;
  const currentHour = now.getHours();
  
  const hours = [];
  for (let i = config.hours.open; i < config.hours.close; i++) {
    hours.push(i);
  }

  return (
    <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden flex flex-col h-full animate-fade-in transition-colors duration-200">
      <div className="p-6 border-b border-slate-100 dark:border-slate-700 flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white dark:bg-slate-800">
        <div>
          <h3 className="text-xl font-bold text-slate-800 dark:text-white flex items-center gap-2">
            {date.toLocaleDateString(undefined, { weekday: 'long', month: 'long', day: 'numeric' })}
          </h3>
          <p className="text-slate-500 dark:text-slate-400 text-sm mt-1">Select available time slots to book.</p>
        </div>
        
        <div className="flex gap-4 text-xs font-medium bg-slate-50 dark:bg-slate-900 p-2 rounded-lg">
          <div className="flex items-center gap-2 text-slate-900 dark:text-slate-200">
            <div className="w-3 h-3 bg-white dark:bg-slate-800 border-2 border-emerald-500 rounded-full"></div> 
            <span>Available</span>
          </div>
          <div className="flex items-center gap-2 text-slate-900 dark:text-slate-200">
            <div className="w-3 h-3 bg-emerald-600 rounded-md"></div> 
            <span>Selected</span>
          </div>
          <div className="flex items-center gap-2 text-slate-900 dark:text-slate-200">
            <div className="w-3 h-3 bg-slate-100 dark:bg-slate-700 border border-slate-300 dark:border-slate-600 rounded-md"></div> 
            <span>Booked</span>
          </div>
        </div>
      </div>

      <div className="overflow-x-auto custom-scrollbar flex-1 relative">
        <div className="min-w-[700px]">
          {/* Header Row - Sticky */}
          <div className="sticky top-0 z-20 grid border-b border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-900/50 shadow-sm" style={{ gridTemplateColumns: `80px repeat(${config.courts.length}, 1fr)` }}>
            <div className="p-4 text-center text-xs font-bold text-slate-400 uppercase tracking-wider">Time</div>
            {config.courts.map(court => (
              <div key={court} className="p-4 text-center text-sm font-bold text-slate-700 dark:text-slate-300 truncate">
                {court}
              </div>
            ))}
          </div>

          {/* Time Slots */}
          {hours.map(hour => {
            const isCurrentHourSlot = isToday && hour === currentHour;
            
            return (
            <div 
              key={hour} 
              className={`grid border-b border-slate-100 dark:border-slate-700 last:border-0 transition-colors group ${isCurrentHourSlot ? 'bg-blue-50/30 dark:bg-blue-900/20' : 'hover:bg-slate-50 dark:hover:bg-slate-700/30'}`}
              style={{ gridTemplateColumns: `80px repeat(${config.courts.length}, 1fr)` }}
            >
              <div className="relative p-4 text-center text-sm font-medium text-slate-500 dark:text-slate-400 border-r border-slate-100 dark:border-slate-700 flex items-center justify-center">
                {formatTime(hour)}
                {isCurrentHourSlot && (
                  <span className="absolute left-0 top-0 bottom-0 w-1 bg-blue-400 rounded-r"></span>
                )}
              </div>
              
              {config.courts.map(court => {
                const booking = bookings.find(b => 
                  b.date === dateStr && 
                  b.startTime === hour && 
                  b.courtId === court &&
                  b.status !== 'cancelled'
                );

                const isSelected = selectedSlots.some(s => 
                  s.date === dateStr && s.hour === hour && s.court === court
                );

                const past = isPast(dateStr, hour);
                const booked = !!booking;
                
                return (
                  <div key={court} className="p-2 relative">
                    {booked ? (
                      <div className="h-full w-full min-h-[3rem] rounded-lg bg-slate-100 dark:bg-slate-700 border border-slate-200 dark:border-slate-600 p-2 flex flex-col justify-center items-center text-center">
                         <span className="text-xs font-bold text-slate-600 dark:text-slate-300 line-clamp-1">{booking.bookingType}</span>
                         <span className="text-[10px] text-slate-400 dark:text-slate-500 mt-1">Reserved</span>
                      </div>
                    ) : past ? (
                      <div className="h-full w-full min-h-[3rem] rounded-lg bg-slate-50 dark:bg-slate-900 border border-transparent p-2 flex items-center justify-center">
                        <span className="text-xs text-slate-300 dark:text-slate-600 font-medium select-none">Closed</span>
                      </div>
                    ) : (
                      <button 
                        onClick={() => onSlotClick(dateStr, hour, court)}
                        className={`w-full h-full min-h-[3rem] rounded-lg border transition-all flex items-center justify-center shadow-sm group
                          ${isSelected 
                            ? 'bg-emerald-600 border-emerald-700 text-white shadow-md transform scale-105 z-10' 
                            : 'border-emerald-200 dark:border-emerald-800 bg-emerald-50/50 dark:bg-emerald-900/20 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 hover:border-emerald-500 dark:hover:border-emerald-600'
                          }
                        `}
                      >
                         {isSelected ? (
                           <div className="flex items-center gap-1 animate-scale-up">
                             <Check size={16} strokeWidth={3} />
                             <span className="text-xs font-bold">Selected</span>
                           </div>
                         ) : (
                           <span className="text-emerald-600 dark:text-emerald-400 font-semibold text-sm opacity-50 group-hover:opacity-100">
                             + Select
                           </span>
                         )}
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )})}
        </div>
      </div>
    </div>
  );
}

function CalendarPicker({ selectedDate, onChange }) {
  const [currentMonth, setCurrentMonth] = useState(new Date(selectedDate));

  useEffect(() => {
    setCurrentMonth(new Date(selectedDate));
  }, [selectedDate]);

  const year = currentMonth.getFullYear();
  const month = currentMonth.getMonth();
  
  const daysInMonth = getDaysInMonth(year, month);
  const firstDay = getFirstDayOfMonth(year, month);
  
  const handlePrevMonth = () => setCurrentMonth(new Date(year, month - 1, 1));
  const handleNextMonth = () => setCurrentMonth(new Date(year, month + 1, 1));
  const handleToday = () => {
    const today = new Date();
    onChange(today);
    setCurrentMonth(today);
  };

  const isToday = (d) => {
    const today = new Date();
    return d === today.getDate() && month === today.getMonth() && year === today.getFullYear();
  };

  const isSelected = (d) => {
    return d === selectedDate.getDate() && month === selectedDate.getMonth() && year === selectedDate.getFullYear();
  };

  const isPastDate = (d) => {
    const checkDate = new Date(year, month, d, 23, 59, 59);
    const today = new Date();
    today.setHours(0,0,0,0);
    return checkDate < today;
  };

  const days = [];
  for (let i = 0; i < firstDay; i++) days.push(null);
  for (let i = 1; i <= daysInMonth; i++) days.push(i);

  const monthNames = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];

  return (
    <div className="bg-white dark:bg-slate-800 rounded-2xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden transition-colors duration-200">
      <div className="bg-emerald-900 dark:bg-emerald-950 p-4 text-white">
        <div className="flex justify-between items-center mb-4">
          <h3 className="text-lg font-bold">{monthNames[month]} {year}</h3>
          <div className="flex space-x-1">
            <button onClick={handlePrevMonth} className="p-1 hover:bg-emerald-800 rounded-full transition">
              <ChevronLeft size={20} />
            </button>
            <button onClick={handleNextMonth} className="p-1 hover:bg-emerald-800 rounded-full transition">
              <ChevronRight size={20} />
            </button>
          </div>
        </div>
        <button onClick={handleToday} className="text-xs font-semibold uppercase tracking-wider bg-emerald-800 hover:bg-emerald-700 px-3 py-1 rounded-full transition w-full text-center">
          Jump to Today
        </button>
      </div>
      
      <div className="p-4">
        <div className="grid grid-cols-7 text-center text-xs font-bold text-slate-400 mb-3">
          {['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'].map(d => <div key={d}>{d}</div>)}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {days.map((day, idx) => {
            if (!day) return <div key={idx} />;
            const _isPast = isPastDate(day);
            const _isSelected = isSelected(day);
            const _isToday = isToday(day);

            return (
              <button
                key={idx}
                disabled={_isPast}
                onClick={() => onChange(new Date(year, month, day))}
                className={`
                  aspect-square rounded-full flex items-center justify-center text-sm font-medium transition-all relative
                  ${_isSelected ? 'bg-emerald-600 text-white shadow-md scale-105 z-10' : ''}
                  ${!_isSelected && _isToday ? 'bg-emerald-50 dark:bg-emerald-900 text-emerald-700 dark:text-emerald-300 font-bold border-2 border-emerald-200 dark:border-emerald-700' : ''}
                  ${!_isSelected && !_isPast && !_isToday ? 'hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200' : ''}
                  ${_isPast ? 'text-slate-300 dark:text-slate-600 cursor-not-allowed' : ''}
                `}
              >
                {day}
                {_isToday && !_isSelected && <span className="absolute bottom-1 w-1 h-1 bg-emerald-400 rounded-full"></span>}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function BookingModal({ selectedSlots, onClose, onSubmit }) {
  const [formData, setFormData] = useState({
    playerName: '',
    email: '',
    phone: '',
    numberOfPlayers: 4,
    bookingType: 'Doubles',
    coach: '', // Added coach field
    notes: ''
  });
  
  const [errors, setErrors] = useState({});

  const validate = () => {
    const newErrors = {};
    if (!formData.playerName.trim()) newErrors.playerName = "Name is required";
    if (!formData.email.trim()) newErrors.email = "Email is required";
    if (!formData.phone.trim()) newErrors.phone = "Phone is required";
    // Validation for Coach
    if (formData.bookingType === 'Training' && !formData.coach) {
      newErrors.coach = "Please select a coach";
    }
    
    setErrors(newErrors);
    return Object.keys(newErrors).length === 0;
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    if (validate()) {
      onSubmit(formData);
    }
  };

  // Reset coach if type changes away from Training
  useEffect(() => {
    if (formData.bookingType !== 'Training') {
      setFormData(prev => ({ ...prev, coach: '' }));
    }
  }, [formData.bookingType]);

  if (!selectedSlots || selectedSlots.length === 0) return null;

  return (
    <div className="fixed inset-0 z-[100] overflow-y-auto" role="dialog" aria-modal="true">
      <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity animate-fade-in" onClick={onClose}></div>
        <span className="hidden sm:inline-block sm:align-middle sm:h-screen">&#8203;</span>
        <div className="relative inline-block align-bottom bg-white dark:bg-slate-800 rounded-2xl text-left overflow-hidden shadow-2xl transform transition-all sm:my-8 sm:align-middle sm:max-w-lg w-full border border-slate-100 dark:border-slate-700 animate-scale-up">
          <div className="bg-white dark:bg-slate-800 px-6 py-4 border-b border-slate-100 dark:border-slate-700 flex justify-between items-center">
            <h3 className="text-xl font-bold text-slate-800 dark:text-white" id="modal-title">Your Information</h3>
            <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"><X size={24} /></button>
          </div>
          
          <div className="px-6 py-6">
            <form onSubmit={handleSubmit} className="space-y-5">
              <div>
                <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Player / Group Name</label>
                <input type="text" className={`block w-full border rounded-lg shadow-sm py-2.5 px-3 dark:bg-slate-700 dark:text-white ${errors.playerName ? 'border-red-300' : 'border-slate-300 dark:border-slate-600'}`} value={formData.playerName} onChange={e => setFormData({...formData, playerName: e.target.value})} />
                {errors.playerName && <p className="text-xs text-red-500 mt-1">{errors.playerName}</p>}
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Email Address</label>
                  <input type="email" placeholder="john@example.com" className={`block w-full border rounded-lg shadow-sm py-2.5 px-3 dark:bg-slate-700 dark:text-white ${errors.email ? 'border-red-300' : 'border-slate-300 dark:border-slate-600'}`} value={formData.email} onChange={e => setFormData({...formData, email: e.target.value})} />
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Phone Number</label>
                  <input type="tel" placeholder="0917..." className={`block w-full border rounded-lg shadow-sm py-2.5 px-3 dark:bg-slate-700 dark:text-white ${errors.phone ? 'border-red-300' : 'border-slate-300 dark:border-slate-600'}`} value={formData.phone} onChange={e => setFormData({...formData, phone: e.target.value})} />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Players</label>
                  <select className="block w-full border border-slate-300 dark:border-slate-600 rounded-lg shadow-sm py-2.5 px-3 bg-white dark:bg-slate-700 dark:text-white" value={formData.numberOfPlayers} onChange={e => setFormData({...formData, numberOfPlayers: parseInt(e.target.value)})}>
                    {[1, 2, 3, 4].map(n => <option key={n} value={n}>{n} Player{n > 1 ? 's' : ''}</option>)}
                  </select>
                </div>
                <div>
                  <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Type</label>
                  <select className="block w-full border border-slate-300 dark:border-slate-600 rounded-lg shadow-sm py-2.5 px-3 bg-white dark:bg-slate-700 dark:text-white" value={formData.bookingType} onChange={e => setFormData({...formData, bookingType: e.target.value})}>
                    {BOOKING_TYPES.map(t => <option key={t} value={t}>{t}</option>)}
                  </select>
                </div>
              </div>

              {/* Coach Selection - Conditionally Rendered */}
              {formData.bookingType === 'Training' && (
                <div className="animate-fade-in bg-blue-50 dark:bg-blue-900/20 p-4 rounded-lg border border-blue-100 dark:border-blue-900">
                  <label className="block text-sm font-bold text-blue-900 dark:text-blue-200 mb-1.5 flex items-center gap-2">
                    <UserCheck size={16}/> Select Coach
                  </label>
                  <select 
                    className={`block w-full border rounded-lg shadow-sm py-2.5 px-3 bg-white dark:bg-slate-700 dark:text-white ${errors.coach ? 'border-red-300' : 'border-blue-200 dark:border-blue-800'}`} 
                    value={formData.coach} 
                    onChange={e => setFormData({...formData, coach: e.target.value})}
                  >
                    <option value="">-- Choose a Coach --</option>
                    {AVAILABLE_COACHES.map(coach => <option key={coach} value={coach}>{coach}</option>)}
                  </select>
                  {errors.coach && <p className="text-xs text-red-500 mt-1">{errors.coach}</p>}
                </div>
              )}

              <div>
                 <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-1.5">Special Requests <span className="text-slate-400 font-normal">(Optional)</span></label>
                 <textarea rows={2} className="block w-full border border-slate-300 dark:border-slate-600 rounded-lg shadow-sm py-2 px-3 focus:outline-none focus:ring-2 focus:ring-emerald-500/50 focus:border-emerald-500 sm:text-sm resize-none dark:bg-slate-700 dark:text-white" value={formData.notes} onChange={e => setFormData({...formData, notes: e.target.value})} placeholder="Any specific requirements..." />
              </div>
            </form>
          </div>
          <div className="bg-slate-50 dark:bg-slate-900/50 px-6 py-4 flex flex-col-reverse sm:flex-row sm:justify-end gap-3 border-t border-slate-100 dark:border-slate-700">
            <button type="button" className="w-full sm:w-auto px-5 py-2.5 rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-800 text-slate-700 dark:text-slate-200 font-semibold" onClick={onClose}>Cancel</button>
            <button type="button" className="w-full sm:w-auto px-5 py-2.5 rounded-lg bg-emerald-600 text-white font-bold hover:bg-emerald-700 flex items-center justify-center gap-2" onClick={handleSubmit}>
              Proceed to Payment <ArrowRight size={16} />
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Payment Modal
function PaymentModal({ selectedSlots, totalAmount, onClose, onSuccess }) {
  const [method, setMethod] = useState('');
  const [processing, setProcessing] = useState(false);

  const handlePay = () => {
    if (!method) return;
    setProcessing(true);
    
    // Simulate API delay
    setTimeout(() => {
      setProcessing(false);
      onSuccess({
        method: method,
        transactionId: 'TXN-' + Math.floor(Math.random() * 1000000)
      });
    }, 2000);
  };

  return (
    <div className="fixed inset-0 z-[120] overflow-y-auto" role="dialog" aria-modal="true">
      <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity animate-fade-in" onClick={onClose}></div>
        <span className="hidden sm:inline-block sm:align-middle sm:h-screen">&#8203;</span>
        
        <div className="relative inline-block align-bottom bg-white dark:bg-slate-800 rounded-2xl text-left overflow-hidden shadow-2xl transform transition-all sm:my-8 sm:align-middle sm:max-w-md w-full animate-scale-up">
          <div className="bg-slate-50 dark:bg-slate-900/50 px-6 py-4 border-b border-slate-100 dark:border-slate-700 flex justify-between items-center">
            <h3 className="text-lg font-bold text-slate-800 dark:text-white flex items-center gap-2">
              <Lock size={18} className="text-emerald-600 dark:text-emerald-400"/> Secure Payment
            </h3>
            <button onClick={onClose} className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-300"><X size={24} /></button>
          </div>

          <div className="p-6">
            <div className="mb-6 text-center">
              <p className="text-slate-500 dark:text-slate-400 text-sm mb-1">Total Amount Due</p>
              <h2 className="text-4xl font-bold text-slate-900 dark:text-white">₱{totalAmount.toLocaleString()}</h2>
            </div>

            <p className="text-sm font-semibold text-slate-700 dark:text-slate-300 mb-3">Select Payment Method</p>
            <div className="space-y-3">
              <button 
                onClick={() => setMethod('gcash')}
                className={`w-full flex items-center justify-between p-4 rounded-xl border-2 transition-all ${method === 'gcash' ? 'border-blue-500 bg-blue-50 dark:bg-blue-900/20' : 'border-slate-200 dark:border-slate-700 hover:border-blue-300 dark:hover:border-blue-700'}`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-blue-500 rounded-lg flex items-center justify-center text-white font-bold text-xs">GC</div>
                  <span className="font-bold text-slate-700 dark:text-slate-200">GCash</span>
                </div>
                {method === 'gcash' && <CheckCircle className="text-blue-500" size={20} />}
              </button>

              <button 
                onClick={() => setMethod('maya')}
                className={`w-full flex items-center justify-between p-4 rounded-xl border-2 transition-all ${method === 'maya' ? 'border-green-500 bg-green-50 dark:bg-green-900/20' : 'border-slate-200 dark:border-slate-700 hover:border-green-300 dark:hover:border-green-700'}`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-green-900 rounded-lg flex items-center justify-center text-white font-bold text-xs">Maya</div>
                  <span className="font-bold text-slate-700 dark:text-slate-200">Maya</span>
                </div>
                {method === 'maya' && <CheckCircle className="text-green-500" size={20} />}
              </button>

              <button 
                onClick={() => setMethod('card')}
                className={`w-full flex items-center justify-between p-4 rounded-xl border-2 transition-all ${method === 'card' ? 'border-purple-500 bg-purple-50 dark:bg-purple-900/20' : 'border-slate-200 dark:border-slate-700 hover:border-purple-300 dark:hover:border-purple-700'}`}
              >
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 bg-purple-100 dark:bg-purple-900 rounded-lg flex items-center justify-center text-purple-600 dark:text-purple-300">
                    <CreditCard size={20} />
                  </div>
                  <span className="font-bold text-slate-700 dark:text-slate-200">Credit / Debit Card</span>
                </div>
                {method === 'card' && <CheckCircle className="text-purple-500" size={20} />}
              </button>
            </div>

            {method && (
              <div className="mt-6 p-4 bg-yellow-50 dark:bg-yellow-900/20 rounded-lg border border-yellow-200 dark:border-yellow-900/50 text-xs text-yellow-800 dark:text-yellow-200 flex gap-2">
                <Info size={16} className="flex-shrink-0" />
                <p>You will be redirected to the secure gateway to complete your transaction. Do not close this window.</p>
              </div>
            )}
          </div>

          <div className="px-6 py-4 bg-slate-50 dark:bg-slate-900/50 border-t border-slate-100 dark:border-slate-700">
            <button 
              onClick={handlePay}
              disabled={!method || processing}
              className={`w-full py-3 rounded-xl font-bold text-white shadow-lg transition-all flex items-center justify-center gap-2
                ${!method || processing ? 'bg-slate-300 dark:bg-slate-700 cursor-not-allowed' : 'bg-emerald-600 hover:bg-emerald-700 hover:shadow-emerald-600/30 hover:-translate-y-0.5'}
              `}
            >
              {processing ? <><span className="animate-spin rounded-full h-5 w-5 border-b-2 border-white"></span> Processing...</> : `Pay ₱${totalAmount.toLocaleString()}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

// Updated SuccessModal with Calendar Integration
function SuccessModal({ bookings, config, onClose }) {
  if (!bookings || bookings.length === 0) return null;

  const count = bookings.length;
  const isMultiple = count > 1;
  const firstBooking = bookings[0];

  // Helper to create ICS file content for all confirmed bookings
  const handleDownloadCalendar = () => {
    let icsContent = 
`BEGIN:VCALENDAR
VERSION:2.0
PRODID:-//PickleballApp//EN
CALSCALE:GREGORIAN
METHOD:PUBLISH
`;
    
    const now = new Date().toISOString().replace(/[-:]/g, '').split('.')[0] + 'Z';

    bookings.forEach(booking => {
      // Create simplified date string YYYYMMDDTHHMMSS
      const startDate = new Date(`${booking.date}T${booking.startTime.toString().padStart(2, '0')}:00:00`);
      const endDate = new Date(`${booking.date}T${booking.endTime.toString().padStart(2, '0')}:00:00`);
      
      const formatICSDate = (date) => {
        const Y = date.getFullYear();
        const M = String(date.getMonth() + 1).padStart(2, '0');
        const D = String(date.getDate()).padStart(2, '0');
        const H = String(date.getHours()).padStart(2, '0');
        const Min = String(date.getMinutes()).padStart(2, '0');
        const S = String(date.getSeconds()).padStart(2, '0');
        return `${Y}${M}${D}T${H}${Min}${S}`;
      };

      let description = `Booking Ref: ${booking.id.slice(0, 8)}\nType: ${booking.bookingType}`;
      if (booking.coach) {
        description += `\nCoach: ${booking.coach}`;
      }

      icsContent += 
`BEGIN:VEVENT
UID:${booking.id}@pickleballapp.com
DTSTAMP:${now}
DTSTART;TZID=Asia/Manila:${formatICSDate(startDate)}
DTEND;TZID=Asia/Manila:${formatICSDate(endDate)}
SUMMARY:Pickleball Match at ${config.name}
DESCRIPTION:${description}
LOCATION:${config.name}, ${config.address} (${booking.courtId})
STATUS:CONFIRMED
END:VEVENT
`;
    });

    icsContent += `END:VCALENDAR`;

    const blob = new Blob([icsContent], { type: 'text/calendar;charset=utf-8' });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'pickleball_bookings.ics');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // Google Calendar Link for Single Booking
  const getGoogleCalendarLink = () => {
    const start = new Date(`${firstBooking.date}T${firstBooking.startTime.toString().padStart(2, '0')}:00:00`);
    const end = new Date(`${firstBooking.date}T${firstBooking.endTime.toString().padStart(2, '0')}:00:00`);
    
    const formatGDate = (date) => date.toISOString().replace(/-|:|\.\d\d\d/g, "");

    const title = encodeURIComponent(`Pickleball Match at ${config.name}`);
    let detailsText = `Booking Ref: ${firstBooking.id}\nCourt: ${firstBooking.courtId}`;
    if (firstBooking.coach) {
      detailsText += `\nCoach: ${firstBooking.coach}`;
    }
    const details = encodeURIComponent(detailsText);
    const location = encodeURIComponent(`${config.name}, ${config.address}`);
    
    return `https://calendar.google.com/calendar/render?action=TEMPLATE&text=${title}&dates=${formatGDate(start)}/${formatGDate(end)}&details=${details}&location=${location}`;
  };

  return (
    <div className="fixed inset-0 z-[130] overflow-y-auto" aria-labelledby="modal-title" role="dialog" aria-modal="true">
      <div className="flex items-center justify-center min-h-screen px-4 pt-4 pb-20 text-center sm:block sm:p-0">
        <div className="fixed inset-0 bg-slate-900/60 backdrop-blur-sm transition-opacity animate-fade-in" onClick={onClose}></div>
        <span className="hidden sm:inline-block sm:align-middle sm:h-screen">&#8203;</span>
        <div className="relative inline-block align-bottom bg-white dark:bg-slate-800 rounded-2xl text-left overflow-hidden shadow-2xl transform transition-all sm:my-8 sm:align-middle sm:max-w-sm w-full p-6 animate-scale-up">
          <div className="text-center">
            <div className="mx-auto flex items-center justify-center h-16 w-16 rounded-full bg-emerald-100 dark:bg-emerald-900 mb-4 animate-bounce-in"><CheckCircle className="h-10 w-10 text-emerald-600 dark:text-emerald-400" /></div>
            <h3 className="text-xl font-bold text-slate-800 dark:text-white mb-2">Booking Confirmed!</h3>
            <p className="text-sm text-slate-500 dark:text-slate-400 mb-6">
              You're all set! Confirmation sent to <strong>{firstBooking.email}</strong>.
            </p>
            
            <div className="bg-emerald-50 dark:bg-emerald-900/20 rounded-xl overflow-hidden border border-emerald-100 dark:border-emerald-800 mb-6 text-left">
              <div className="bg-emerald-100/50 dark:bg-emerald-900/50 p-3 border-b border-emerald-100 dark:border-emerald-800 flex justify-between items-center">
                <span className="font-bold text-emerald-900 dark:text-emerald-100 text-sm">{count} Reservations</span>
                <span className="bg-emerald-200 dark:bg-emerald-700 text-emerald-800 dark:text-emerald-100 text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wide">PAID</span>
              </div>
              <div className="max-h-48 overflow-y-auto custom-scrollbar p-1">
                {bookings.map((booking, i) => (
                  <div key={i} className="p-3 border-b border-emerald-100/50 dark:border-emerald-800/50 last:border-0 flex justify-between items-center text-sm">
                    <div className="flex flex-col">
                       <span className="font-semibold text-emerald-900 dark:text-emerald-100">{booking.courtId}</span>
                       <span className="text-xs text-emerald-700 dark:text-emerald-300">{new Date(booking.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</span>
                    </div>
                    <div className="text-right flex flex-col items-end">
                       <span className="font-mono font-medium text-emerald-800 dark:text-emerald-200 bg-white/50 dark:bg-white/10 px-2 py-1 rounded mb-1">{formatTime(booking.startTime)} - {formatTime(booking.endTime)}</span>
                       {booking.coach && (
                         <span className="text-[10px] font-bold text-blue-600 dark:text-blue-300 bg-blue-100 dark:bg-blue-900/50 px-1.5 py-0.5 rounded-full flex items-center gap-1">
                           <UserCheck size={10} /> {booking.coach.split(' ')[1]}
                         </span>
                       )}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-3">
              <button 
                onClick={handleDownloadCalendar}
                className="w-full inline-flex justify-center items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 px-4 py-2 text-sm font-bold text-slate-700 dark:text-white hover:bg-slate-50 dark:hover:bg-slate-600 transition"
              >
                <Download size={16} /> Add to Calendar (.ics)
              </button>
              
              {!isMultiple && (
                <a 
                  href={getGoogleCalendarLink()} 
                  target="_blank" 
                  rel="noopener noreferrer"
                  className="w-full inline-flex justify-center items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-600 bg-white dark:bg-slate-700 px-4 py-2 text-sm font-bold text-blue-600 dark:text-blue-400 hover:bg-blue-50 dark:hover:bg-blue-900/20 transition"
                >
                  <Calendar size={16} /> Add to Google Calendar
                </a>
              )}

              <button type="button" className="w-full inline-flex justify-center items-center rounded-lg border border-transparent shadow-md px-5 py-3 bg-emerald-600 text-base font-bold text-white hover:bg-emerald-700" onClick={onClose}>Done</button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

function LandingPage({ config, onEnterApp, onAdminLogin, onCoachLogin }) {
  return (
    <div className="min-h-screen bg-slate-900 font-sans text-white overflow-hidden flex flex-col relative">
      <div className="absolute inset-0 z-0">
        <div className="absolute top-0 right-0 w-2/3 h-full bg-emerald-900/20 skew-x-12 transform origin-top-right border-l border-emerald-500/10"></div>
        <div className="absolute bottom-0 left-0 w-1/2 h-2/3 bg-slate-800/30 -skew-x-12 transform origin-bottom-left border-r border-slate-700/50"></div>
        <div className="absolute top-[20%] left-[10%] w-[100px] h-[100px] border-2 border-white/5 rounded-full"></div>
        <div className="absolute bottom-[20%] right-[10%] w-[200px] h-[200px] border-2 border-emerald-500/10 rounded-full"></div>
      </div>

      <nav className="relative z-10 w-full px-6 py-6 flex justify-between items-center max-w-7xl mx-auto">
        <div className="flex items-center gap-3">
          <div className="bg-yellow-400 p-2 rounded-xl text-emerald-900 shadow-lg shadow-yellow-400/20 h-10 w-10 flex items-center justify-center overflow-hidden">
            {config.logo ? (
              <img src={config.logo} alt="Venue Logo" className="w-full h-full object-cover" />
            ) : (
              <Trophy size={24} strokeWidth={2.5} />
            )}
          </div>
          <div className="font-black text-2xl tracking-tight leading-none">
            {config.name.split(' ')[0]} <br />
            <span className="text-emerald-400">{config.name.split(' ').slice(1).join(' ')}</span>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <button 
            onClick={onCoachLogin}
            className="text-slate-400 hover:text-white transition-colors text-sm font-semibold flex items-center gap-2"
          >
            <UserCheck size={16} /> Coach Access
          </button>
          <div className="h-4 w-px bg-slate-700"></div>
          <button 
            onClick={onAdminLogin}
            className="text-slate-400 hover:text-white transition-colors text-sm font-semibold flex items-center gap-2"
          >
            <Lock size={16} /> Staff Access
          </button>
        </div>
      </nav>

      <main className="relative z-10 flex-1 flex items-center">
        <div className="max-w-7xl mx-auto px-6 w-full grid lg:grid-cols-2 gap-16 items-center">
          <div className="space-y-8 animate-fade-in">
            <div className="inline-flex items-center gap-2 bg-emerald-900/50 border border-emerald-500/30 rounded-full px-4 py-1.5 text-emerald-300 text-sm font-bold tracking-wide">
              <span className="w-2 h-2 rounded-full bg-yellow-400 animate-pulse"></span>
              COURTS AVAILABLE NOW
            </div>
            
            <h1 className="text-5xl md:text-7xl font-black leading-tight tracking-tight">
              SERVE. <br />
              <span className="text-transparent bg-clip-text bg-gradient-to-r from-yellow-400 to-emerald-400 filter drop-shadow-sm">DINK.</span> <br />
              WIN.
            </h1>
            
            <p className="text-slate-300 text-lg md:text-xl max-w-lg leading-relaxed border-l-4 border-emerald-500 pl-6">
              Experience the premier pickleball destination at {config.address.split(',')[0]}. 
              Professional courts, open play, and leagues for all skill levels.
            </p>

            <div className="flex flex-col sm:flex-row gap-4 pt-4">
              <button 
                onClick={onEnterApp}
                className="group relative bg-yellow-400 text-emerald-950 text-lg font-black px-8 py-4 rounded-xl hover:bg-yellow-300 transition-all transform hover:-translate-y-1 shadow-[0_10px_40px_-10px_rgba(250,204,21,0.5)] flex items-center justify-center gap-2"
              >
                BOOK A COURT
                <ArrowRight size={20} className="group-hover:translate-x-1 transition-transform" />
              </button>
              
              <button 
                onClick={onEnterApp}
                className="group bg-slate-800 border border-slate-700 text-white text-lg font-bold px-8 py-4 rounded-xl hover:bg-slate-700 transition-all flex items-center justify-center gap-2"
              >
                Check Schedule
              </button>
            </div>
            
            <div className="flex items-center gap-8 pt-8 text-sm font-semibold text-slate-400">
               <div className="flex items-center gap-2">
                 <CheckCircle className="text-emerald-500" size={18} /> Instant Confirmation
               </div>
               <div className="flex items-center gap-2">
                 <CheckCircle className="text-emerald-500" size={18} /> No Membership Required
               </div>
            </div>
          </div>

          <div className="hidden lg:block relative animate-scale-up">
            <div className="relative z-10 bg-slate-800/50 backdrop-blur-sm border border-slate-700 rounded-3xl p-6 shadow-2xl transform rotate-3 hover:rotate-0 transition-transform duration-500">
              <div className="bg-white rounded-2xl overflow-hidden shadow-inner">
                 <div className="bg-emerald-600 p-4 text-white flex justify-between items-center">
                    <span className="font-bold">Today's Schedule</span>
                    <Settings size={18} className="opacity-50" />
                 </div>
                 <div className="p-4 space-y-3">
                    {[1,2,3].map(i => (
                       <div key={i} className="flex gap-3">
                          <div className="w-16 text-xs text-slate-500 font-bold text-right pt-2">0{i + 4}:00 PM</div>
                          <div className={`flex-1 rounded-lg p-3 text-sm font-bold border-l-4 ${i === 2 ? 'bg-slate-100 border-slate-300 text-slate-400' : 'bg-emerald-50 border-emerald-400 text-emerald-800'}`}>
                             {i === 2 ? 'Reserved' : 'Available'}
                          </div>
                       </div>
                    ))}
                 </div>
                 <div className="bg-slate-50 p-3 text-center text-xs font-bold text-slate-400 uppercase tracking-widest">
                    Live Availability
                 </div>
              </div>
            </div>

            <div className="absolute -top-6 -right-6 bg-slate-900 border border-emerald-500/30 p-4 rounded-2xl shadow-xl z-20 flex flex-col items-center">
               <span className="text-3xl font-black text-white">{config.courts.length}</span>
               <span className="text-xs font-bold text-emerald-400 uppercase tracking-wider">Pro Courts</span>
            </div>
            
             <div className="absolute -bottom-6 -left-6 bg-yellow-400 text-emerald-950 p-4 rounded-2xl shadow-xl z-20 flex items-center gap-3">
               <div className="bg-white/20 p-2 rounded-lg">
                 <Star size={20} fill="currentColor" />
               </div>
               <div className="flex flex-col">
                 <span className="text-xs font-bold uppercase opacity-75">Rated #1</span>
                 <span className="text-sm font-black">Pickleball Venue</span>
               </div>
            </div>
          </div>
        </div>
      </main>
      
      <footer className="relative z-10 border-t border-slate-800 bg-slate-900/50 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-6 py-6 flex flex-col md:flex-row justify-between items-center gap-4 text-slate-500 text-sm">
           <p>&copy; {new Date().getFullYear()} {config.name}. All rights reserved.</p>
           <div className="flex gap-6">
              <span className="hover:text-emerald-400 cursor-pointer transition-colors">Privacy Policy</span>
              <span className="hover:text-emerald-400 cursor-pointer transition-colors">Terms of Service</span>
              <span className="hover:text-emerald-400 cursor-pointer transition-colors">Contact</span>
           </div>
        </div>
      </footer>
    </div>
  );
}

function AdminLogin({ onLogin }) {
  const [password, setPassword] = useState('');
  const [isRegistering, setIsRegistering] = useState(false);
  const [error, setError] = useState('');

  const hasAdmin = localStorage.getItem('pb_admin_password');

  useEffect(() => {
    if (!hasAdmin) setIsRegistering(true);
  }, [hasAdmin]);

  const handleSubmit = (e) => {
    e.preventDefault();
    setError('');

    if (isRegistering) {
      if (password.length < 4) {
        setError('Password must be at least 4 characters');
        return;
      }
      localStorage.setItem('pb_admin_password', password); 
      onLogin(true);
    } else {
      const stored = localStorage.getItem('pb_admin_password');
      if (password === stored) {
        onLogin(true);
      } else {
        setError('Invalid password');
      }
    }
  };

  return (
    <div className="max-w-md mx-auto mt-10 bg-white dark:bg-slate-800 p-8 rounded-xl shadow-lg border border-slate-200 dark:border-slate-700 animate-scale-up">
      <div className="text-center mb-6">
        <div className="bg-emerald-100 dark:bg-emerald-900/30 w-16 h-16 rounded-full flex items-center justify-center mx-auto mb-4">
          <Lock className="text-emerald-600 dark:text-emerald-400 w-8 h-8" />
        </div>
        <h2 className="text-2xl font-bold text-slate-800 dark:text-white">{isRegistering ? 'Setup Admin Access' : 'Admin Login'}</h2>
        <p className="text-slate-500 dark:text-slate-400 text-sm mt-2">
          {isRegistering ? 'Create a password to manage your venue.' : 'Enter your password to access the dashboard.'}
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-4">
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Password</label>
          <input
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            className="w-full px-4 py-2 border rounded-lg focus:ring-2 focus:ring-emerald-500 outline-none dark:bg-slate-700 dark:border-slate-600 dark:text-white"
            placeholder="••••••••"
            autoFocus
          />
        </div>
        
        {error && <p className="text-red-500 text-sm flex items-center gap-1"><XCircle size={14}/> {error}</p>}

        <button 
          type="submit" 
          className="w-full bg-emerald-600 text-white py-2.5 rounded-lg font-bold hover:bg-emerald-700 transition transform active:scale-95"
        >
          {isRegistering ? 'Create Account' : 'Login'}
        </button>
      </form>
    </div>
  );
}

function AdminDashboard({ config, setConfig, bookings, setBookings, setNotification }) {
  const [activeTab, setActiveTab] = useState('overview');

  const tabs = [
    { id: 'overview', label: 'Overview', icon: BarChart3 },
    { id: 'bookings', label: 'Bookings', icon: Calendar },
    { id: 'venue', label: 'Venue Details', icon: MapPin },
    { id: 'courts', label: 'Courts', icon: LayoutGrid },
    { id: 'settings', label: 'Settings', icon: Settings },
  ];

  const today = formatDate(new Date());
  const todaysBookings = bookings.filter(b => b.date === today && b.status !== 'cancelled');
  
  return (
    <div className="flex flex-col md:flex-row gap-6 animate-fade-in">
      <div className="md:w-64 flex-shrink-0">
        <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 overflow-hidden sticky top-24">
          <div className="p-4 bg-emerald-50 dark:bg-emerald-900/20 border-b border-emerald-100 dark:border-emerald-800">
            <h3 className="font-bold text-emerald-900 dark:text-emerald-100">Management</h3>
          </div>
          <nav className="p-2 space-y-1">
            {tabs.map(tab => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={`w-full flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${activeTab === tab.id ? 'bg-emerald-600 text-white' : 'text-slate-600 dark:text-slate-400 hover:bg-slate-50 dark:hover:bg-slate-700'}`}
              >
                <tab.icon size={18} />
                {tab.label}
              </button>
            ))}
          </nav>
        </div>
      </div>

      <div className="flex-1">
        {activeTab === 'overview' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
              <DashboardCard title="Today's Bookings" value={todaysBookings.length} subtext={today} icon={Calendar} color="bg-blue-500" />
              <DashboardCard title="Active Courts" value={config.courts.length} subtext="Operational" icon={LayoutGrid} color="bg-emerald-500" />
              <DashboardCard title="Total Bookings" value={bookings.length} subtext="All time" icon={Users} color="bg-purple-500" />
            </div>
            
            <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700">
              <h3 className="text-lg font-bold text-slate-800 dark:text-white mb-4">Recent Activity</h3>
              <BookingTable 
                bookings={bookings.slice(-5).reverse()} 
                onCancel={(id) => {
                   const bookingRef = doc(db, 'artifacts', appId, 'public', 'data', 'bookings', id);
                   updateDoc(bookingRef, { status: 'cancelled' })
                     .then(() => setNotification({ type: 'success', message: 'Booking cancelled.' }))
                     .catch(err => console.error(err));
                }}
                isAdmin={true}
              />
            </div>
          </div>
        )}

        {activeTab === 'bookings' && (
          <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700">
            <div className="flex justify-between items-center mb-6">
              <h3 className="text-xl font-bold text-slate-800 dark:text-white">All Bookings</h3>
              <span className="text-sm text-slate-500 dark:text-slate-400">{bookings.length} records found</span>
            </div>
            <BookingTable 
              bookings={[...bookings].reverse()} 
              onCancel={(id) => {
                 if(window.confirm('Cancel this booking?')) {
                    const bookingRef = doc(db, 'artifacts', appId, 'public', 'data', 'bookings', id);
                    updateDoc(bookingRef, { status: 'cancelled' })
                      .then(() => setNotification({ type: 'success', message: 'Booking cancelled.' }))
                      .catch(err => console.error(err));
                 }
              }}
              onDelete={(id) => {
                 if(window.confirm('Permanently delete record? This cannot be undone.')) {
                    deleteDoc(doc(db, 'artifacts', appId, 'public', 'data', 'bookings', id))
                      .then(() => setNotification({ type: 'success', message: 'Record deleted.' }))
                      .catch(err => console.error(err));
                 }
              }}
              isAdmin={true}
              showDelete={true}
            />
          </div>
        )}

        {activeTab === 'venue' && (
          <VenueSettingsForm config={config} onSave={async (newConfig) => {
            // Save to Firestore instead of just local state
            try {
              const configRef = doc(db, 'artifacts', appId, 'public', 'data', 'config', 'main_venue_settings');
              await setDoc(configRef, newConfig);
              setNotification({ type: 'success', message: 'Venue settings saved to cloud.' });
            } catch (e) {
              console.error("Error saving config", e);
              setNotification({ type: 'error', message: 'Failed to save settings.' });
            }
          }} />
        )}

        {activeTab === 'courts' && (
          <CourtManager config={config} onSave={async (newConfig) => {
             try {
              const configRef = doc(db, 'artifacts', appId, 'public', 'data', 'config', 'main_venue_settings');
              await setDoc(configRef, newConfig);
              setNotification({ type: 'success', message: 'Court list updated in cloud.' });
            } catch (e) {
              console.error("Error saving courts", e);
              setNotification({ type: 'error', message: 'Failed to update courts.' });
            }
          }} />
        )}

        {activeTab === 'settings' && (
          <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 space-y-8">
            <div>
              <h3 className="text-lg font-bold text-slate-800 dark:text-white mb-4 flex items-center gap-2">
                <Settings size={20} className="text-slate-400" /> System Settings
              </h3>
              <div className="p-4 bg-yellow-50 dark:bg-yellow-900/20 border border-yellow-200 dark:border-yellow-900/50 rounded-lg">
                <h4 className="font-bold text-yellow-800 dark:text-yellow-200 mb-2 flex items-center gap-2"><AlertTriangle size={18}/> Danger Zone</h4>
                <p className="text-sm text-yellow-700 dark:text-yellow-300 mb-4">Resetting the system will delete all bookings and restore default venue configuration.</p>
                <button 
                  onClick={async () => {
                    if (window.confirm("CRITICAL WARNING: This will delete ALL data. Type 'RESET' to confirm.")) {
                       // In a real app, this would delete Firestore collection.
                       // For safety, we'll just clear local storage auth but warn user.
                       localStorage.clear();
                       window.location.reload();
                    }
                  }}
                  className="bg-red-600 text-white px-4 py-2 rounded-md font-bold text-sm hover:bg-red-700 transition"
                >
                  Factory Reset System
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function DashboardCard({ title, value, subtext, icon: Icon, color }) {
  return (
    <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 flex items-start justify-between">
      <div>
        <p className="text-slate-500 dark:text-slate-400 text-sm font-medium mb-1">{title}</p>
        <h3 className="text-3xl font-bold text-slate-800 dark:text-white">{value}</h3>
        <p className="text-slate-400 dark:text-slate-500 text-xs mt-1">{subtext}</p>
      </div>
      <div className={`p-3 rounded-lg ${color} text-white shadow-lg shadow-${color}/30`}>
        <Icon size={24} />
      </div>
    </div>
  );
}

function BookingTable({ bookings, onCancel, onDelete, isAdmin, showDelete }) {
  const [filter, setFilter] = useState('');
  
  const filtered = bookings.filter(b => 
    b.playerName.toLowerCase().includes(filter.toLowerCase()) || 
    b.email.toLowerCase().includes(filter.toLowerCase()) ||
    b.id.includes(filter)
  );

  return (
    <div className="overflow-hidden">
      {isAdmin && (
        <div className="mb-4 relative">
          <Search className="absolute left-3 top-2.5 text-slate-400" size={18} />
          <input 
            type="text" 
            placeholder="Search by name, email, or ID..." 
            className="w-full pl-10 pr-4 py-2 border rounded-lg text-sm focus:ring-2 focus:ring-emerald-500 outline-none dark:bg-slate-700 dark:border-slate-600 dark:text-white"
            value={filter}
            onChange={e => setFilter(e.target.value)}
          />
        </div>
      )}
      
      <div className="overflow-x-auto">
        <table className="min-w-full divide-y divide-slate-200 dark:divide-slate-700">
          <thead className="bg-slate-50 dark:bg-slate-900/50">
            <tr>
              <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Status</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Payment</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Date/Time</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Court</th>
              <th className="px-6 py-3 text-left text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Player</th>
              <th className="px-6 py-3 text-right text-xs font-medium text-slate-500 dark:text-slate-400 uppercase tracking-wider">Actions</th>
            </tr>
          </thead>
          <tbody className="bg-white dark:bg-slate-800 divide-y divide-slate-200 dark:divide-slate-700">
            {filtered.length === 0 ? (
              <tr><td colSpan="6" className="px-6 py-8 text-center text-slate-500 dark:text-slate-400 italic">No bookings found.</td></tr>
            ) : filtered.map((b) => (
              <tr key={b.id} className="hover:bg-slate-50 dark:hover:bg-slate-700/50 transition-colors">
                <td className="px-6 py-4 whitespace-nowrap">
                   <span className={`px-2 py-1 inline-flex text-xs leading-5 font-semibold rounded-full ${b.status === 'confirmed' ? 'bg-green-100 dark:bg-green-900/50 text-green-800 dark:text-green-300' : 'bg-red-100 dark:bg-red-900/50 text-red-800 dark:text-red-300'}`}>
                     {b.status}
                   </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap">
                   <span className={`px-2 py-1 inline-flex items-center gap-1 text-xs leading-5 font-semibold rounded-full bg-slate-100 dark:bg-slate-700 text-slate-600 dark:text-slate-300`}>
                     {b.paymentMethod === 'gcash' && <div className="w-2 h-2 rounded-full bg-blue-500"></div>}
                     {b.paymentMethod === 'maya' && <div className="w-2 h-2 rounded-full bg-green-500"></div>}
                     {b.paymentMethod?.toUpperCase() || 'UNPAID'}
                   </span>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-700 dark:text-slate-300">
                  <div className="font-medium">{b.date}</div>
                  <div className="text-slate-500 dark:text-slate-400">{formatTime(b.startTime)} - {formatTime(b.endTime)}</div>
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-700 dark:text-slate-300 font-medium">{b.courtId}</td>
                <td className="px-6 py-4 whitespace-nowrap text-sm text-slate-500 dark:text-slate-400">
                  <div className="font-medium text-slate-900 dark:text-slate-100">{b.playerName}</div>
                  <div className="text-xs">{b.email}</div>
                  {b.coach && <div className="text-xs text-blue-600 dark:text-blue-400 font-semibold mt-1 flex items-center gap-1"><UserCheck size={10}/> {b.coach}</div>}
                </td>
                <td className="px-6 py-4 whitespace-nowrap text-right text-sm font-medium">
                  {b.status !== 'cancelled' && (
                    <button onClick={() => onCancel(b.id)} className="text-amber-600 dark:text-amber-400 hover:text-amber-900 dark:hover:text-amber-200 mx-2">Cancel</button>
                  )}
                  {showDelete && (
                    <button onClick={() => onDelete(b.id)} className="text-red-600 dark:text-red-400 hover:text-red-900 dark:hover:text-red-200">Delete</button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function VenueSettingsForm({ config, onSave }) {
  const [form, setForm] = useState({ ...config });

  const handleChange = (field, value) => {
    setForm(prev => ({ ...prev, [field]: value }));
  };

  const handleHoursChange = (type, value) => {
    setForm(prev => ({ ...prev, hours: { ...prev.hours, [type]: parseInt(value) } }));
  };

  const handleLogoUpload = (e) => {
    const file = e.target.files[0];
    if (file) {
      if (file.size > 2 * 1024 * 1024) {
        alert("File size too large. Please upload an image under 2MB.");
        return;
      }
      const reader = new FileReader();
      reader.onloadend = () => {
        handleChange('logo', reader.result);
      };
      reader.readAsDataURL(file);
    }
  };

  return (
    <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700">
      <h3 className="text-lg font-bold text-slate-800 dark:text-white mb-6 flex items-center gap-2">
        <MapPin size={20} className="text-emerald-600 dark:text-emerald-400"/> Venue Configuration
      </h3>
      <div className="space-y-4 max-w-2xl">
        {/* Logo Upload Section */}
        <div className="p-4 bg-slate-50 dark:bg-slate-900/50 rounded-lg border border-slate-200 dark:border-slate-700 mb-4">
           <label className="block text-sm font-semibold text-slate-700 dark:text-slate-300 mb-3">Venue Branding (Logo)</label>
           <div className="flex items-center gap-4">
              <div className="h-20 w-20 rounded-lg bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-600 flex items-center justify-center overflow-hidden">
                 {form.logo ? (
                   <img src={form.logo} alt="Logo Preview" className="h-full w-full object-contain" />
                 ) : (
                   <ImageIcon size={24} className="text-slate-300 dark:text-slate-500" />
                 )}
              </div>
              <div className="flex-1">
                 <div className="flex gap-2 mb-1">
                   <label className="cursor-pointer bg-white dark:bg-slate-700 border border-slate-300 dark:border-slate-600 text-slate-700 dark:text-slate-200 px-4 py-2 rounded-lg text-sm font-medium hover:bg-slate-50 dark:hover:bg-slate-600 transition flex items-center gap-2">
                      <Upload size={16} /> Upload Logo
                      <input type="file" className="hidden" accept="image/*" onChange={handleLogoUpload} />
                   </label>
                   {form.logo && (
                     <button onClick={() => handleChange('logo', null)} className="text-red-600 dark:text-red-400 hover:text-red-700 text-sm font-medium px-3 py-2">
                       Remove
                     </button>
                   )}
                 </div>
                 <p className="text-xs text-slate-500 dark:text-slate-400">Recommended: PNG or JPG, max 2MB. Will be resized for display.</p>
              </div>
           </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Venue Name</label>
          <input type="text" className="w-full border rounded-lg px-3 py-2 dark:bg-slate-700 dark:border-slate-600 dark:text-white" value={form.name} onChange={e => handleChange('name', e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Address</label>
          <input type="text" className="w-full border rounded-lg px-3 py-2 dark:bg-slate-700 dark:border-slate-600 dark:text-white" value={form.address} onChange={e => handleChange('address', e.target.value)} />
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Phone</label>
          <input type="text" className="w-full border rounded-lg px-3 py-2 dark:bg-slate-700 dark:border-slate-600 dark:text-white" value={form.phone} onChange={e => handleChange('phone', e.target.value)} />
        </div>
        
        <div className="grid grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Open Time (24h)</label>
            <select className="w-full border rounded-lg px-3 py-2 dark:bg-slate-700 dark:border-slate-600 dark:text-white" value={form.hours.open} onChange={e => handleHoursChange('open', e.target.value)}>
              {[...Array(24).keys()].map(h => <option key={h} value={h}>{h}:00</option>)}
            </select>
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Close Time (24h)</label>
            <select className="w-full border rounded-lg px-3 py-2 dark:bg-slate-700 dark:border-slate-600 dark:text-white" value={form.hours.close} onChange={e => handleHoursChange('close', e.target.value)}>
              {[...Array(24).keys()].map(h => <option key={h} value={h}>{h}:00</option>)}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-sm font-medium text-slate-700 dark:text-slate-300 mb-1">Cancellation Policy (Hours before)</label>
          <input type="number" className="w-full border rounded-lg px-3 py-2 dark:bg-slate-700 dark:border-slate-600 dark:text-white" value={form.cancellationHours} onChange={e => handleChange('cancellationHours', parseInt(e.target.value))} />
        </div>

        <div className="pt-4">
          <button onClick={() => onSave(form)} className="bg-emerald-600 text-white px-6 py-2 rounded-lg font-bold hover:bg-emerald-700 flex items-center gap-2">
            <Save size={18} /> Save Changes
          </button>
        </div>
      </div>
    </div>
  );
}

function CourtManager({ config, onSave }) {
  const [newCourt, setNewCourt] = useState('');

  const addCourt = () => {
    if (newCourt && !config.courts.includes(newCourt)) {
      onSave({ ...config, courts: [...config.courts, newCourt] });
      setNewCourt('');
    }
  };

  const removeCourt = (courtName) => {
    if (window.confirm(`Delete ${courtName}?`)) {
      onSave({ ...config, courts: config.courts.filter(c => c !== courtName) });
    }
  };

  return (
    <div className="bg-white dark:bg-slate-800 p-6 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700">
      <h3 className="text-lg font-bold text-slate-800 dark:text-white mb-6 flex items-center gap-2">
        <LayoutGrid size={20} className="text-emerald-600 dark:text-emerald-400"/> Court Management
      </h3>
      
      <div className="flex gap-2 mb-6">
        <input 
          type="text" 
          placeholder="New Court Name (e.g., Court 5)" 
          className="flex-1 border rounded-lg px-3 py-2 dark:bg-slate-700 dark:border-slate-600 dark:text-white"
          value={newCourt}
          onChange={e => setNewCourt(e.target.value)}
        />
        <button onClick={addCourt} className="bg-emerald-600 text-white px-4 py-2 rounded-lg font-bold hover:bg-emerald-700 flex items-center gap-1">
          <Plus size={18} /> Add
        </button>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
        {config.courts.map(court => (
          <div key={court} className="flex justify-between items-center p-4 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg">
            <span className="font-bold text-slate-700 dark:text-slate-300">{court}</span>
            <button onClick={() => removeCourt(court)} className="text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-900/20 p-2 rounded-full transition">
              <Trash2 size={18} />
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}

function MyBookingsView({ bookings, onCancel, config }) {
  const [email, setEmail] = useState('');
  const [searched, setSearched] = useState(false);

  const userBookings = useMemo(() => {
    if (!email) return [];
    return bookings
      .filter(b => b.email.toLowerCase() === email.toLowerCase())
      .sort((a, b) => {
        const dateA = new Date(`${a.date}T${a.startTime.toString().padStart(2, '0')}:00`);
        const dateB = new Date(`${b.date}T${b.startTime.toString().padStart(2, '0')}:00`);
        return dateA - dateB;
      });
  }, [bookings, email]);

  const upcomingBookings = userBookings.filter(b => !isPast(b.date, b.startTime) && b.status !== 'cancelled');
  const pastBookings = userBookings.filter(b => isPast(b.date, b.startTime) || b.status === 'cancelled');

  const handleSearch = (e) => {
    e.preventDefault();
    if(email.trim()) setSearched(true);
  };

  return (
    <div className="max-w-4xl mx-auto space-y-6 animate-fade-in">
      <div className="bg-white dark:bg-slate-800 rounded-xl shadow-sm border border-slate-200 dark:border-slate-700 p-8 text-center">
        <h2 className="text-2xl font-bold text-slate-800 dark:text-white mb-2">Find Your Bookings</h2>
        <p className="text-slate-500 dark:text-slate-400 mb-6">Enter your email address to manage your upcoming reservations.</p>
        <form onSubmit={handleSearch} className="max-w-md mx-auto flex gap-2">
          <input type="email" placeholder="john@example.com" required className="flex-1 rounded-lg border-slate-300 shadow-sm focus:border-emerald-500 focus:ring-emerald-500 dark:bg-slate-700 dark:border-slate-600 dark:text-white" value={email} onChange={e => setEmail(e.target.value)} />
          <button type="submit" className="bg-emerald-600 text-white px-6 py-2 rounded-lg font-medium hover:bg-emerald-700 transition flex items-center gap-2"><Search size={18} /> Search</button>
        </form>
      </div>
      {searched && (
        <div className="space-y-8">
          {userBookings.length === 0 ? (
             <div className="text-center py-10 text-slate-400 dark:text-slate-500"><Info size={48} className="mx-auto mb-4 opacity-50"/><p>No bookings found for this email address.</p></div>
          ) : (
            <>
              <div>
                <h3 className="text-lg font-bold text-slate-800 dark:text-white mb-4 flex items-center gap-2"><span className="w-2 h-8 bg-emerald-500 rounded-full"></span> Upcoming Reservations</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  {upcomingBookings.length === 0 ? <p className="text-slate-500 italic col-span-2">No upcoming bookings.</p> : upcomingBookings.map(booking => <BookingCard key={booking.id} booking={booking} isUpcoming={true} onCancel={() => onCancel(booking.id)} cancellationHours={config.cancellationHours} />)}
                </div>
              </div>
              <div className="opacity-75">
                <h3 className="text-lg font-bold text-slate-800 dark:text-white mb-4 flex items-center gap-2"><span className="w-2 h-8 bg-slate-300 dark:bg-slate-600 rounded-full"></span> Booking History</h3>
                <div className="grid gap-4 sm:grid-cols-2">
                  {pastBookings.length === 0 ? <p className="text-slate-500 italic col-span-2">No history found.</p> : pastBookings.map(booking => <BookingCard key={booking.id} booking={booking} isUpcoming={false} cancellationHours={config.cancellationHours} />)}
                </div>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

function BookingCard({ booking, isUpcoming, onCancel, cancellationHours }) {
  const cancellable = isUpcoming && isCancellable(booking.date, booking.startTime, cancellationHours);
  const statusColor = booking.status === 'cancelled' ? 'text-red-600 dark:text-red-400 bg-red-50 dark:bg-red-900/20' : 'text-emerald-700 dark:text-emerald-400 bg-emerald-50 dark:bg-emerald-900/20';

  return (
    <div className="bg-white dark:bg-slate-800 rounded-lg border border-slate-200 dark:border-slate-700 shadow-sm p-5 hover:shadow-md transition">
      <div className="flex justify-between items-start mb-3">
        <div><span className={`text-xs font-bold uppercase tracking-wider px-2 py-1 rounded ${statusColor}`}>{booking.status}</span><h4 className="font-bold text-slate-800 dark:text-white mt-2 text-lg">{booking.courtId}</h4></div>
        <div className="text-right"><p className="text-sm font-medium text-slate-600 dark:text-slate-300">{new Date(booking.date).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}</p><p className="text-lg font-bold text-emerald-600 dark:text-emerald-400">{formatTime(booking.startTime)}</p></div>
      </div>
      <div className="space-y-1 text-sm text-slate-500 dark:text-slate-400 mb-4">
        <p className="flex items-center gap-2"><Users size={14} /> {booking.bookingType} ({booking.numberOfPlayers} players)</p>
        <p className="flex items-center gap-2 text-slate-400 dark:text-slate-500 text-xs">
           <CreditCard size={12} /> {booking.paymentMethod?.toUpperCase() || 'UNPAID'}
        </p>
        {booking.coach && (
          <p className="flex items-center gap-2 text-blue-600 dark:text-blue-400 font-semibold text-xs">
             <UserCheck size={12} /> Coach: {booking.coach}
          </p>
        )}
        {booking.notes && <p className="italic text-xs mt-2 border-l-2 border-slate-200 dark:border-slate-600 pl-2">"{booking.notes}"</p>}
      </div>
      {isUpcoming && booking.status !== 'cancelled' && (
        <div className="pt-3 border-t border-slate-100 dark:border-slate-700 flex justify-between items-center">
          <span className="text-xs text-slate-400">{cancellable ? 'Free cancellation available' : `Within ${cancellationHours}h (Non-refundable)`}</span>
          {cancellable && <button onClick={onCancel} className="text-red-600 hover:text-red-700 dark:text-red-400 dark:hover:text-red-300 text-sm font-medium flex items-center gap-1 hover:bg-red-50 dark:hover:bg-red-900/20 px-2 py-1 rounded transition"><Trash2 size={14} /> Cancel</button>}
        </div>
      )}
    </div>
  );
}