// Import the functions you need from the SDKs you need
import { initializeApp } from "firebase/app";
import { getAnalytics } from "firebase/analytics";
// TODO: Add SDKs for Firebase products that you want to use
// https://firebase.google.com/docs/web/setup#available-libraries

// Your web app's Firebase configuration
// For Firebase JS SDK v7.20.0 and later, measurementId is optional
const firebaseConfig = {
  apiKey: "AIzaSyB6a4AgpcMayiJ5vQMxgK3vsEchXnim4rM",
  authDomain: "pickleball-live-31e1c.firebaseapp.com",
  projectId: "pickleball-live-31e1c",
  storageBucket: "pickleball-live-31e1c.firebasestorage.app",
  messagingSenderId: "479149060992",
  appId: "1:479149060992:web:cfe0d7454989a2a83e0765",
  measurementId: "G-DJHPREJS33"
};

// Initialize Firebase
const app = initializeApp(firebaseConfig);
const analytics = getAnalytics(app);