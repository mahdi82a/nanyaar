const firebaseConfig = {
  apiKey: "AIzaSyAxnY9jWKvyh9_KC5YeIBzCd_orqUx3yYo",
  authDomain: "nanyaar-a0b96.firebaseapp.com",
  projectId: "nanyaar-a0b96",
  storageBucket: "nanyaar-a0b96.firebasestorage.app",
  messagingSenderId: "698599408911",
  appId: "1:698599408911:web:748ba098cb97f3ce9baa7a"
};

let auth = null;
let db = null;

if (typeof firebase !== 'undefined') {
  try {
    if (!firebase.apps.length) {
      firebase.initializeApp(firebaseConfig);
    }
    auth = firebase.auth();
    db = firebase.firestore();
  } catch (e) {
    console.error('Firebase initialization error:', e);
  }
}
