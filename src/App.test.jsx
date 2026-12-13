import { render, screen } from '@testing-library/react';
import { beforeEach, expect, test, vi } from 'vitest';
import firebase from 'firebase/compat/app';
import { useAuthState } from 'react-firebase-hooks/auth';
import { useCollectionData } from 'react-firebase-hooks/firestore';
import App from './App';

// The real Firebase SDK needs a network and a browser, so these tests swap
// it for a stand-in that only has the pieces App.jsx touches.
vi.mock('firebase/compat/app', () => {
  const auth = { currentUser: null, signInWithPopup: vi.fn(), signOut: vi.fn() };
  const messages = { orderBy: vi.fn(() => ({})), add: vi.fn() };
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

beforeEach(() => {
  auth.currentUser = null;
  useAuthState.mockReturnValue([null]);
  useCollectionData.mockReturnValue([undefined]);
  // jsdom has no layout, so it doesn't implement scrollIntoView.
  Element.prototype.scrollIntoView = vi.fn();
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
  useCollectionData.mockReturnValue([
    [
      { uid: 'me', text: 'hello there' },
      { uid: 'someone-else', text: 'hi back', displayName: 'Sam', photoURL: '' },
    ],
  ]);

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
