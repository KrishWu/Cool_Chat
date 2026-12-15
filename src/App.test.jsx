import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import firebase from 'firebase/compat/app';
import { useAuthState } from 'react-firebase-hooks/auth';
import { useCollectionData } from 'react-firebase-hooks/firestore';
import App from './App';

// The real Firebase SDK needs a network and a browser, so these tests swap
// it for a stand-in that only has the pieces App.jsx touches.
vi.mock('firebase/compat/app', () => {
  const auth = { currentUser: null, signInWithPopup: vi.fn(), signOut: vi.fn() };
  // Like a real Firestore query, each step returns a new query, and the
  // query remembers what it was asked for.
  const makeQuery = (asked) => ({
    ...asked,
    orderBy: (field) => makeQuery({ ...asked, orderedBy: field }),
    limitToLast: (limit) => makeQuery({ ...asked, limit }),
    withConverter: (converter) => makeQuery({ ...asked, converter }),
  });
  const messages = { ...makeQuery({}), add: vi.fn() };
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
const messagesRef = firebase.firestore().collection('messages');

// A Firestore document as the SDK hands it over: the id is on the snapshot,
// not in the data.
const doc = (id, data) => ({ id, data: () => data });

// What the messages collection holds. Undefined means "still loading".
let docs;
// Set when the listener on the collection fails, for example when the
// database refuses the read.
let loadError;

const me = { uid: 'me', displayName: 'Me', photoURL: 'https://example.com/me.png' };

function signIn() {
  auth.currentUser = me;
  useAuthState.mockReturnValue([me]);
}

const messageBox = () => screen.getByPlaceholderText('CoolChat');

function send(text) {
  fireEvent.change(messageBox(), { target: { value: text } });
  fireEvent.submit(messageBox().closest('form'));
}

beforeEach(() => {
  auth.currentUser = null;
  docs = undefined;
  loadError = undefined;
  useAuthState.mockReturnValue([null]);
  messagesRef.add.mockReset();
  messagesRef.add.mockResolvedValue(undefined);
  // Like the real hook: keep only the newest documents when the query has a
  // limit, read each one through the query's converter when it has one, and
  // report "loading" until there is either data or an error. Also like the
  // real hook, hand back the same array for as long as the documents and the
  // query stay the same. App.jsx scrolls the feed when that array changes, so
  // a new array on every render would scroll on every render and hide a
  // scroll that is missing.
  let last = {};
  useCollectionData.mockImplementation((query) => {
    if (last.docs !== docs || last.limit !== query.limit || last.converter !== query.converter) {
      last = {
        docs,
        limit: query.limit,
        converter: query.converter,
        values: docs
          ?.slice(-(query.limit ?? Infinity))
          .map((d) => (query.converter ? query.converter.fromFirestore(d, {}) : d.data())),
      };
    }
    return [last.values, docs === undefined && loadError === undefined, loadError];
  });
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
  signIn();
  docs = [
    doc('message-1', { uid: 'me', text: 'hello there' }),
    doc('message-2', { uid: 'someone-else', text: 'hi back', displayName: 'Sam', photoURL: '' }),
  ];

  render(<App />);

  expect(screen.getByRole('button', { name: 'Sign Out' })).toBeInTheDocument();
  expect(screen.queryByRole('button', { name: 'Sign in with Google' })).not.toBeInTheDocument();
  expect(messageBox()).toBeInTheDocument();

  expect(screen.getByText('hello there')).toHaveClass('bubbleSent');
  expect(screen.getByText('hi back')).not.toHaveClass('bubbleSent');
  expect(screen.getByText('Sam')).toBeInTheDocument();

  // The feed scrolls to the newest message once messages are on screen.
  expect(Element.prototype.scrollIntoView).toHaveBeenCalled();
});

test('says so while messages are loading', () => {
  signIn();

  render(<App />);

  expect(screen.getByText('Loading messages…')).toBeInTheDocument();
  expect(screen.queryByRole('alert')).not.toBeInTheDocument();
});

test('says so when messages cannot be loaded', () => {
  signIn();
  loadError = new Error('permission-denied');

  render(<App />);

  expect(screen.getByRole('alert')).toHaveTextContent('Could not load messages');
  expect(screen.queryByText('Loading messages…')).not.toBeInTheDocument();
});

test('shows only the newest 100 messages, oldest first', () => {
  signIn();
  docs = Array.from({ length: 120 }, (_, i) =>
    doc(`message-${i}`, { uid: 'me', text: `message ${i}` })
  );

  render(<App />);

  expect(useCollectionData.mock.lastCall[0]).toMatchObject({ orderedBy: 'createdAt', limit: 100 });
  const shown = [...document.querySelectorAll('.message')].map((m) => m.textContent);
  expect(shown).toHaveLength(100);
  expect(shown[0]).toBe('message 20');
  expect(shown[99]).toBe('message 119');
});

test('a message holding the wrong kind of data does not break the chat', () => {
  signIn();
  docs = [
    doc('good', { uid: 'someone-else', text: 'still here', displayName: 'Sam', photoURL: '' }),
    doc('odd-name', {
      uid: 'someone-else',
      text: 'odd name',
      displayName: { a: 1 },
      photoURL: { a: 1 },
    }),
    doc('odd-text', { uid: 'someone-else', text: { a: 1 }, displayName: 'Mallory' }),
    doc('odd-text-mine', { uid: 'me', text: ['x'] }),
    doc('only-spaces', { uid: 'me', text: '   ' }),
  ];

  render(<App />);

  expect(screen.getByText('still here')).toBeInTheDocument();
  expect(screen.getByText('odd name')).toBeInTheDocument();
  // Messages with no readable text are left out.
  expect(screen.queryByText('Mallory')).not.toBeInTheDocument();
  expect(document.querySelectorAll('.message')).toHaveLength(2);
});

test('shows a stand-in picture when a message has none', () => {
  signIn();
  docs = [doc('message-1', { uid: 'someone-else', text: 'hi', displayName: 'Sam', photoURL: '' })];

  render(<App />);

  const src = screen.getByAltText('Avatar').getAttribute('src');
  expect(src).toBe('/default-avatar.svg');
  // The picture has to ship with the app. Files in public/ are served from
  // the top of the site, so a path with no file behind it is a broken image.
  expect(existsSync(join(import.meta.dirname, '..', 'public', src))).toBe(true);
});

test('sends what was typed, without the spaces around it, and clears the box', () => {
  signIn();
  docs = [];
  render(<App />);

  send('  hi  ');

  expect(messagesRef.add).toHaveBeenCalledTimes(1);
  expect(messagesRef.add.mock.calls[0][0]).toMatchObject({
    text: 'hi',
    uid: 'me',
    displayName: 'Me',
    photoURL: 'https://example.com/me.png',
  });
  expect(messageBox()).toHaveValue('');
});

test('does not send a message twice while the first send is still waiting', () => {
  signIn();
  docs = [];
  // On a slow or lost connection the send does not finish.
  messagesRef.add.mockReturnValue(new Promise(() => {}));
  render(<App />);

  send('hi');
  fireEvent.submit(messageBox().closest('form'));

  expect(messagesRef.add).toHaveBeenCalledTimes(1);
});

test('does not send a message that is only spaces', () => {
  signIn();
  docs = [];
  render(<App />);

  send('   ');

  expect(messagesRef.add).not.toHaveBeenCalled();
});

test('stops typing at the longest message the database accepts', () => {
  signIn();
  docs = [];
  render(<App />);

  // firestore.rules accepts text shorter than 255 characters.
  expect(messageBox()).toHaveAttribute('maxlength', '254');
});

test('puts the text back and says so when a send is refused', async () => {
  signIn();
  docs = [];
  messagesRef.add.mockRejectedValue(new Error('permission-denied'));
  render(<App />);

  send('hi');

  expect(await screen.findByRole('alert')).toHaveTextContent('was not sent');
  expect(messageBox()).toHaveValue('hi');
});

test('keeps what was typed since, when an earlier send is refused', async () => {
  signIn();
  docs = [];
  messagesRef.add.mockRejectedValue(new Error('permission-denied'));
  render(<App />);

  send('first');
  fireEvent.change(messageBox(), { target: { value: 'second' } });

  expect(await screen.findByRole('alert')).toHaveTextContent('was not sent');
  expect(messageBox()).toHaveValue('second');
});

test('shows the "not sent" note at the end of the feed, not under the message box', async () => {
  signIn();
  docs = [doc('message-1', { uid: 'someone-else', text: 'earlier', displayName: 'Sam', photoURL: '' })];
  messagesRef.add.mockRejectedValue(new Error('permission-denied'));
  render(<App />);

  send('hi');

  // The feed has a fixed height and scrolls. A note under the message box
  // would make the page taller instead and push it down the screen.
  const note = await screen.findByRole('alert');
  const feed = screen.getByRole('main');
  expect(feed).toContainElement(note);
  expect(
    screen.getByText('earlier').compareDocumentPosition(note) & Node.DOCUMENT_POSITION_FOLLOWING,
  ).toBeTruthy();
});

test('scrolls the "not sent" note into view', async () => {
  signIn();
  docs = [doc('message-1', { uid: 'someone-else', text: 'earlier', displayName: 'Sam', photoURL: '' })];
  messagesRef.add.mockRejectedValue(new Error('permission-denied'));
  render(<App />);
  const scroll = Element.prototype.scrollIntoView;
  await waitFor(() => expect(scroll).toHaveBeenCalledTimes(1));

  send('hi');

  // In a full feed the note lands below the last message, out of sight,
  // unless the feed scrolls to something that comes after it.
  const note = await screen.findByRole('alert');
  await waitFor(() => expect(scroll).toHaveBeenCalledTimes(2));
  const scrolledTo = scroll.mock.contexts.at(-1);
  expect(note.compareDocumentPosition(scrolledTo) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
});
