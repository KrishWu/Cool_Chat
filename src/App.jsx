import React, { useEffect, useRef, useState } from "react";
import "./App.css";

import firebase from "firebase/compat/app";
import "firebase/compat/firestore";
import "firebase/compat/auth";

import { useAuthState } from "react-firebase-hooks/auth";
import { useCollectionData } from "react-firebase-hooks/firestore";

firebase.initializeApp({
  apiKey: "AIzaSyA9N72liY0tkJX2_S6Acc5v7H3YiI0cvu0",
  authDomain: "cool-chat-a6d35.firebaseapp.com",
  projectId: "cool-chat-a6d35",
  storageBucket: "cool-chat-a6d35.appspot.com",
  messagingSenderId: "749064420129",
  appId: "1:749064420129:web:f0cb0bc445b947a2395c60",
  measurementId: "G-6ZBTN5S12R",
});

const auth = firebase.auth();
const firestore = firebase.firestore();

// The longest message firestore.rules accepts: it wants fewer than 255
// characters.
const MAX_MESSAGE_LENGTH = 254;

// How many messages the chat loads and shows, counting back from the newest.
const MESSAGE_LIMIT = 100;

// Shown next to a message whose sender has no picture. The file is in
// public/.
const DEFAULT_AVATAR = "/default-avatar.svg";

// Anyone who is signed in can store a message, and nothing here can be sure
// what the database let through. React throws when it is handed an object
// where it expects text, which would blank the page for every visitor, so
// every field read from a message is forced to text.
const asText = (value) => (typeof value === "string" ? value : "");

// Turns a stored message into the fields the chat shows, and adds the
// Firestore document id so the list below has a stable React key. This has
// to be one shared object: Firestore treats a query with a different
// converter object as a different query. A new converter on every render
// would make useCollectionData drop its results and subscribe again on every
// render, in an endless loop, and no messages would ever show.
const messageConverter = {
  toFirestore: (message) => message,
  fromFirestore: (snapshot, options) => {
    const data = snapshot.data(options);

    return {
      id: snapshot.id,
      uid: asText(data.uid),
      text: asText(data.text),
      displayName: asText(data.displayName),
      photoURL: asText(data.photoURL),
    };
  },
};

function App() {
  const [user] = useAuthState(auth);

  return (
    <div className="App">
      <header>
        <h1>Cool Chat!</h1>
          <a href="https://krishwu.com" target="_blank" rel="noopener noreferrer">
            <h2>by Krish Wu</h2>
          </a>
        <SignOut />
      </header>

      <section>{user ? <ChatRoom /> : <SignIn />}</section>
    </div>
  );
}

function SignIn() {
  const signInWithGoogle = () => {
    const provider = new firebase.auth.GoogleAuthProvider();
    auth.signInWithPopup(provider);
  };

  return <button onClick={signInWithGoogle}>Sign in with Google</button>;
}

function SignOut() {
  return (
    auth.currentUser && <button onClick={() => auth.signOut()}>Sign Out</button>
  );
}

function ChatRoom() {
  const dummy = useRef();
  const messagesRef = firestore.collection("messages");
  const query = messagesRef
    .orderBy("createdAt")
    .limitToLast(MESSAGE_LIMIT)
    .withConverter(messageConverter);

  const [messages, loading, error] = useCollectionData(query);

  const [formValue, setFormValue] = useState("");
  const [sendFailed, setSendFailed] = useState(false);

  // Keep the end of the feed in view: when messages change, and when the
  // "not sent" note appears there.
  useEffect(() => {
    dummy.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, sendFailed]);

  const sendMessage = async (e) => {
    e.preventDefault();

    const text = formValue.trim();
    if (text === "") return;

    const { uid, photoURL, displayName } = auth.currentUser;

    // Empty the box before the send finishes. The message shows in the feed
    // straight away, but add() only finishes once the server has answered.
    // Waiting for that left the text in the box on a slow connection, and
    // pressing Enter again sent it a second time.
    setFormValue("");
    setSendFailed(false);

    try {
      await messagesRef.add({
        text,
        createdAt: firebase.firestore.FieldValue.serverTimestamp(),
        uid,
        photoURL,
        displayName,
      });
    } catch {
      // The server refused the message, and Firestore has taken it back out
      // of the feed. Say so, and put the text back unless something new has
      // been typed since.
      setSendFailed(true);
      setFormValue((current) => (current === "" ? text : current));
    }
  };

  return (
    <>
      {/* <div className="mainContainer"> */}
      <main>
        {loading && <p className="status">Loading messages…</p>}
        {error && (
          <p className="status error" role="alert">
            Could not load messages. Reload the page to try again.
          </p>
        )}
        {messages &&
          messages
            .filter((msg) => msg.text.trim() !== "")
            .map((msg) => <ChatMessage key={msg.id} message={msg} />)}
        {/* This note is in the feed, which has a fixed height and scrolls.
            Under the message box it made the page taller and pushed it down
            the screen. */}
        {sendFailed && (
          <p className="status error notSent" role="alert">
            That message was not sent. Please try again.
          </p>
        )}

        <span ref={dummy}></span>
      </main>
      {/* </div> */}

      <form onSubmit={sendMessage}>
        <input
          value={formValue}
          onChange={(e) => setFormValue(e.target.value)}
          placeholder="CoolChat"
          maxLength={MAX_MESSAGE_LENGTH}
        />

        {/* <button type="submit" disabled={!formValue}>🕊️</button> */}
      </form>
    </>
  );
}

const ReceivedMessage = (props) => {
  const { text, uid, photoURL, displayName } = props.message;

  const messageClass = uid === auth.currentUser.uid ? "sent" : "received";

  return (
    <>
      <div className={`message ${messageClass}`}>
        <div className="left">
          <img
            src={photoURL || DEFAULT_AVATAR}
            alt="Avatar"
          />
        </div>
        <div className="right">
          <p className="userName">{displayName}</p>
          <p className="textContent">{text}</p>
        </div>
      </div>
    </>
  );
};

const SentMessage = (props) => {
  const { text, uid } = props.message;

  const messageClass = uid === auth.currentUser.uid ? "sent" : "received";

  return (
    <>
      <div className={`message ${messageClass}`}>
        <div className="right">
          <p className="textContent bubbleSent">{text}</p>
        </div>
      </div>
    </>
  );
};

function ChatMessage(props) {
  const { uid } = props.message;
  // messages.scrollTop = messages.scrollHeight

  if (uid === auth.currentUser.uid) {
    return <SentMessage message={props.message} />;
  } else {
    return <ReceivedMessage message={props.message} />;
  }
}

export default App;
