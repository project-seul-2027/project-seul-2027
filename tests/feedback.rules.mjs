import assert from "node:assert/strict";
import { initializeApp } from "firebase/app";
import {
  getFirestore,
  deleteField,
  disableNetwork,
  enableNetwork,
  connectFirestoreEmulator,
  doc,
  getDoc,
  setDoc,
  updateDoc,
  onSnapshot,
} from "firebase/firestore";
// Run with firebase emulators:exec --only firestore --project demo-seul "node tests/feedback.rules.mjs"
const host = process.env.FIRESTORE_EMULATOR_HOST;
if (!/^127[.]0[.]0[.]1:[0-9]+$/.test(host ?? ""))
  throw Error("Start the local Firestore emulator first");
const db = (id) => {
  const d = getFirestore(initializeApp({ projectId: "demo-seul" }, id));
  connectFirestoreEmulator(d, "127.0.0.1", Number(host.split(":")[1]), {
    mockUserToken:
      id === "owner"
        ? id
        : {
            sub: id,
            email: id + "@example.com",
            email_verified: true,
            firebase: { sign_in_provider: "google.com" },
          },
  });
  return d;
};
try {
  const admin = db("owner");
  await setDoc(doc(admin, "config/access"), {
    emails: [
      "a@example.com",
      "b@example.com",
      "c@example.com",
      "d@example.com",
    ],
  });
  for (const [id, travelerId] of [
    ["a", "t1"],
    ["b", "t2"],
    ["c", "t3"],
    ["d", "t4"],
  ])
    await setDoc(doc(admin, "members", id), { travelerId });
  const first = db("a"),
    second = db("b");
  const a = doc(first, "feedback/testidea"),
    b = doc(second, "feedback/testidea");
  await setDoc(doc(admin, "slots/t1"), { uid: "a" });
  await setDoc(a, {
    kind: "idea",
    title: "Test",
    body: "Test",
    area: "Oggi",
    status: "open",
    createdBy: "a",
    createdBySlot: "t1",
    createdAt: 1,
    updatedAt: 1,
    comments: [],
    upvotes: {},
  });
  const seen = new Promise((ok, no) => {
    setTimeout(() => no(Error("timeout")), 8000);
    onSnapshot(
      a,
      (s) => {
        if (s.data()?.upvotes.t2) ok();
      },
      no
    );
  });
  await updateDoc(b, { "upvotes.t2": true, updatedAt: 2 });
  await seen;
  await disableNetwork(second);
  const queued = updateDoc(b, { "upvotes.t2": deleteField(), updatedAt: 3 });
  await updateDoc(a, { "upvotes.t1": true, updatedAt: 3 });
  await enableNetwork(second);
  await queued;
  assert.deepEqual((await getDoc(a)).data().upvotes, {t1: true});
  const comment = {
    id: "comment-b",
    slot: "t2",
    uid: "b",
    text: "ok",
    createdAt: 3,
  };

  await updateDoc(b, { comments: [comment], updatedAt: 3 });
  assert.equal((await getDoc(a)).data().comments.length, 1);
  const poll = doc(first, "feedback/testpoll");
  await setDoc(poll, {
    kind: "poll",
    question: "Test?",
    area: "Oggi",
    format: "choice",
    options: ["a", "b", "c", "d", "e"],
    closed: false,
    createdBy: "a",
    createdBySlot: "t1",
    createdAt: 1,
    updatedAt: 1,
    responses: {},
  });
  for (const [i, client] of [first, second, db("c"), db("d")].entries()) {
    await updateDoc(doc(client, "feedback/testpoll"), {
      ["responses.t" + (i + 1)]: {
        uid: "abcd"[i],
        value: "4",
        note: "ok",
        updatedAt: 2,
      },
      updatedAt: i + 3,
    });
  }
  assert.equal(Object.keys((await getDoc(poll)).data().responses).length, 4);
  await updateDoc(poll, { closed: true, updatedAt: 8 });
  console.log("PASS 4 votes and poll close");
  await updateDoc(a, { status: "planned", updatedAt: 3 });
  assert.equal((await getDoc(b)).data().status, "planned");
  const denied = (e) => e.code === "permission-denied";
  await assert.rejects(updateDoc(b, { status: "done", updatedAt: 4 }), denied);
  await assert.rejects(
    updateDoc(b, { "upvotes.t3": true, updatedAt: 5 }),
    denied
  );
  await assert.rejects(getDoc(doc(db("outside"), "feedback/testidea")), denied);
  console.log("PASS live, status sync, owner, vote and membership checks");
  process.exit(0);
} catch (e) {
  console.error(e);
  process.exit(1);
}

