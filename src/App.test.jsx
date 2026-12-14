import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import firebase from 'firebase/compat/app';
import { useAuthState } from 'react-firebase-hooks/auth';
import { useCollectionData } from 'react-firebase-hooks/firestore';
import App from './App';

// The real Firebase SDK needs a network and a browser, so these tests swap
// it for a stand-in that only has the pieces App.jsx touches.
vi.mock('firebase/compat/app', () => {
  const auth = { currentUser: null, signInWithPopup: vi.fn(), signOut: vi.fn() };
  // Like a real Firestore query, this one remembers the converter it is given.
  const query = { withConverter: (converter) => ({ converter }) };
  const messages = { orderBy: vi.fn(() => query), add: vi.fn() };
  const firestore = { collection: vi.fn(() => messages) };

  return {
    default: {
      initializeApp: vi.fn(),
      auth: Object.assign(() => auth, { GoogleAuthProvider: vi.fn() }),
      firestore: Object.assign(() => firestore, {
        FieldValue: { serverTimestamp: vi.fn() },
      }),
    },
  };
});
vi.mock('firebase/compat/auth', () => ({}));
vi.mock('firebase/compat/firestore', () => ({}));
vi.mock('react-firebase-hooks/auth', () => ({ useAuthState: vi.fn() }));
vi.mock('react-firebase-hooks/firestore', () => ({ useCollectionData: vi.fn() }));

const auth = firebase.auth();

// A Firestore document as the SDK hands it over: the id is on the snapshot,
// not in the data.
const doc = (id, data) => ({ id, data: () => data });

// What the messages collection holds. Undefined means "still loading".
let docs;

beforeEach(() => {
  auth.currentUser = null;
  docs = undefined;
  useAuthState.mockReturnValue([null]);
  // Like the real hook, read each document through the query's converter
  // when it has one, and hand back the bare data when it doesn't.
  useCollectionData.mockImplementation((query) => [
    docs?.map((d) => (query.converter ? query.converter.fromFirestore(d, {}) : d.data())),
  ]);
  // jsdom has no layout, so it doesn't implement scrollIntoView.
  Element.prototype.scrollIntoView = vi.fn();
  vi.spyOn(console, 'error');
});

// React reports problems such as a list item without a key through
// console.error, so a test that causes one fails here. React prints the
// missing-key warning only once per test file, so this fails the first test
// that causes it, not every test that does.
afterEach(() => {
  // Unmount before checking. Vitest runs afterEach hooks in reverse order,
  // so this one runs before the cleanup in setupTests.js. Without this
  // line, errors logged while unmounting would be missed, and a failed
  // check would skip that cleanup and leave this test's DOM in place for
  // the next test.
  cleanup();
  // The spy is missing if beforeEach stopped before creating it.
  const errors = vi.isMockFunction(console.error) ? [...console.error.mock.calls] : [];
  vi.restoreAllMocks();
  expect(errors).toEqual([]);
});

test('shows the sign-in button when signed out', () => {
  render(<App />);

  expect(screen.getByRole('heading', { name: 'Cool Chat!' })).toBeInTheDocument();
  expect(screen.getByRole('button', { name: 'Sign in with Google' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Sign Out' })).not.toBeInTheDocument();
});

test('shows the chat room when signed in', () => {
  const me = { uid: 'me', displayName: 'Me' };
  auth.currentUser = me;
  useAuthState.mockReturnValue([me]);
  docs = [
    doc('message-1', { uid: 'me', text: 'hello there' }),
    doc('message-2', { uid: 'someone-else', text: 'hi back', displayName: 'Sam', photoURL: '' }),
  ];

  render(<App />);

  expect(screen.getByRole('button', { name: 'Sign Out' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Sign in with Google' })).not.toBeInTheDocument();
  expect(screen.getByPlaceholderText('CoolChat')).toBeInTheDocument();

  expect(screen.getByText('hello there')).toHaveClass('bubbleSent');
  expect(screen.getByText('hi back')).not.toHaveClass('bubbleSent');
  expect(screen.getByText('Sam')).toBeInTheDocument();

  // The feed scrolls to the newest message once messages are on screen.
  expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
});
