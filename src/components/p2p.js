import { Peer } from "peerjs";
import celebs from "../data/celebs.json";

const VALIDCHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const LENGTH = 6;

async function sha256(message) {
  const messageBuffer = new TextEncoder().encode(message);
  const hashBuffer = await crypto.subtle.digest("SHA-256", messageBuffer);
  return Array.from(new Uint8Array(hashBuffer))
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function generateRoomCode() {
  let result = "";
  for (let i = LENGTH; i > 0; --i) {
    result += VALIDCHARS[Math.floor(Math.random() * VALIDCHARS.length)];
  }
  return result;
}

export function validateRoomCode(roomCode) {
  return (
    roomCode.length === LENGTH &&
    ![...roomCode].some((character) => !VALIDCHARS.includes(character))
  );
}

async function roomInfo(roomCode, username, friend) {
  const userId = await sha256(`${username}${roomCode}`);
  const friendId = await sha256(`${friend}${roomCode}`);
  return { userId, friendId };
}

function validate(data, friend, roomCode) {
  return (
    data.username &&
    data.roomCode &&
    data.username === friend &&
    data.roomCode === roomCode
  );
}

function handleConnClose(stage, handleError) {
  if (stage !== "playing") {
    handleError(`connection was closed prematurely in stage ${stage}`);
  }
  console.log("closed connection");
}

function startGame(setProfiles, setStatus) {
  setProfiles((previousProfiles) => [
    ...previousProfiles,
    ...celebs.profiles.map((profile) => ({
      ...profile,
      isCeleb: true,
      enabled: true,
    })),
  ]);
  setStatus(4);
}

function handleErrorForPeer(peer, handleError, err) {
  console.log({ err });
  if (err.type === "timeout") {
    handleError(
      "Error: Connection timed out. Your (or your friend's) WiFi may be blocking P2P connections. Try again on a different network?"
    );
  } else if (err.type === "peer-unavailable") {
    handleError("Error: Could not connect. Is the room code correct?");
  } else {
    handleError(`${err.name}: ${err.message}`);
  }
  peer.destroy();
}

export async function createRoom(
  setProfiles,
  setButtonText,
  username,
  friend,
  setStatus,
  setRoomCode,
  setPeer,
  setConn,
  updateProfiles,
  returnToMain,
  handleError
) {
  const roomCode = generateRoomCode();
  console.log("Creating room...");
  console.log("Room ", roomCode);
  console.log("Username ", username);
  console.log("Friend ", friend);
  const { userId, friendId } = await roomInfo(roomCode, username, friend);
  const peer = new Peer(userId);
  setPeer(peer);

  peer.on("open", () => setRoomCode(roomCode));
  peer.on("connection", (conn) => {
    setButtonText("Friend connecting...");
    setConn(conn);
    let stage = "validate";
    const connectionTimeout = setTimeout(() => {
      handleErrorForPeer(peer, handleError, { type: "timeout" });
    }, 10000);

    if (conn.peer !== friendId) {
      conn.close();
      return;
    }

    conn.on("error", (err) =>
      handleErrorForPeer(peer, handleError, err)
    );
    conn.on("data", (data) => {
      if (stage === "validate") {
        if (!validate(data, friend, roomCode)) {
          conn.close();
          handleError("validation of incoming connection failed");
          return;
        }
        conn.send({ username, roomCode });
        stage = "confirmation";
      } else if (stage === "confirmation") {
        if (data === "confirmation") {
          clearTimeout(connectionTimeout);
          setButtonText("Join");
          stage = "playing";
          startGame(setProfiles, setStatus);
        }
      } else if (stage === "playing") {
        updateProfiles(data, conn);
      } else {
        handleError("how did you reach this?");
      }
    });
    conn.on("close", () => {
      clearTimeout(connectionTimeout);
      setButtonText("Join");
      handleConnClose(stage, handleError);
      if (stage === "playing") returnToMain("Connection terminated.");
    });
  });
  peer.on("error", (err) =>
    handleErrorForPeer(peer, handleError, err)
  );
}

export async function joinRoom(
  roomCode,
  username,
  friend,
  setStatus,
  setPeer,
  setConn,
  setProfiles,
  updateProfiles,
  returnToMain,
  handleError
) {
  console.log("Joining...");
  console.log("Room ", roomCode);
  console.log("Username ", username);
  console.log("Friend ", friend);
  const { userId, friendId } = await roomInfo(roomCode, username, friend);
  const peer = new Peer(userId);
  setPeer(peer);

  function onError(err) {
    handleErrorForPeer(peer, handleError, err);
    setPeer();
  }

  const connectionTimeout = setTimeout(
    () => onError({ type: "timeout" }),
    10000
  );
  peer.on("open", () => {
    const conn = peer.connect(friendId);
    setConn(conn);
    let stage = "validate";
    conn.on("error", onError);
    conn.on("open", () => conn.send({ username, roomCode }));
    conn.on("data", (data) => {
      if (stage === "validate") {
        if (!validate(data, friend, roomCode)) {
          conn.close();
          handleError("validation of incoming connection failed");
          return;
        }
        clearTimeout(connectionTimeout);
        stage = "playing";
        conn.send("confirmation");
        startGame(setProfiles, setStatus);
      } else if (stage === "playing") {
        updateProfiles(data, conn);
      } else {
        handleError("how did you reach this?");
      }
    });
    conn.on("close", () => {
      clearTimeout(connectionTimeout);
      handleConnClose(stage, handleError);
      if (stage === "playing") returnToMain("Connection terminated.");
    });
  });
  peer.on("error", onError);
}
