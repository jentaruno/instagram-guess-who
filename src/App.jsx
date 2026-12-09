import { useRef, useState } from "react";
import { checkApprovedFollowers } from "./components/findMutualFollowers.js";
import { createRoom, joinRoom, validateRoomCode } from "./components/p2p.js";
import GameController from "./components/GameController.tsx";
import { FriendUsernameInputSection } from "./FriendUsernameInputSection.jsx";
import { CreateJoinRoomSection } from "./CreateJoinRoomSection.jsx";

export default function App() {
  const [friend, setFriend] = useState("");
  const [username, setUsername] = useState("");
  const gameControllerRef = useRef();
  const [roomCode, setRoomCode] = useState("");
  const [friendRoomCode, setFriendRoomCode] = useState("");
  // status
  // 0 = new page
  // 1 = room created or ready to join
  // 4 = game start
  const [status, setStatus] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [buttonText, setButtonText] = useState("Join");
  const [error, setError] = useState("");
  const [peer, setPeer] = useState();
  const [conn, setConn] = useState();
  const [gameRole, setGameRole] = useState(null);
  function handleClick() {
    setError("");
    setIsLoading(true);
    checkApprovedFollowers(friend.trim(), handleResponse, handleError);
  }

  function setBoardFromUpdater(updater) {
    gameControllerRef.current?.setBoardFromUpdater(updater);
  }

  function handleCreateRoom(username) {
    setError("");
    setRoomCode("");
    setGameRole("host");
    gameControllerRef.current?.resetFollowerState("host");
    createRoom(
      setBoardFromUpdater,
      setButtonText,
      username,
      friend,
      setStatus,
      setRoomCode,
      setPeer,
      setConn,
      handlePeerData,
      returnToMain,
      handleP2PError
    );
  }

  function handleJoinRoom() {
    if (!validateRoomCode(friendRoomCode.toUpperCase())) {
      setError("Error: invalid room code");
      return;
    }
    disconnectPeer();
    setGameRole("client");
    gameControllerRef.current?.resetFollowerState("client");
    setButtonText("Joining...");
    joinRoom(
      friendRoomCode.toUpperCase(),
      username,
      friend,
      setStatus,
      setPeer,
      setConn,
      setBoardFromUpdater,
      handlePeerData,
      returnToMain,
      handleP2PError
    );
  }

  function handleError(data) {
    setIsLoading(false);
    setButtonText("Join");
    setError(data);
  }

  function disconnectPeer() {
    // reset p2p connection
    peer && peer.destroy();
    setPeer();
    setConn();
  }

  function handleP2PError(data) {
    disconnectPeer();
    handleCreateRoom(username);
    handleError(data);
  }

  function handlePeerData(data, connection) {
    gameControllerRef.current?.handlePeerData(data, connection);
  }

  function handleResponse(username) {
    setUsername(username);
    setError("");
    setIsLoading(false);
    setButtonText("Join");
    handleCreateRoom(username);
    setStatus(1);
  }

  function returnToMain(errorMsg) {
    disconnectPeer();
    errorMsg && setError(errorMsg);
    setRoomCode("");
    setFriendRoomCode("");
    setStatus(0);
    setUsername("");
    setFriend("");
    setGameRole(null);
    gameControllerRef.current?.resetFollowerState(null);
    setIsLoading(false);
    setButtonText("Join");
  }

  return (
    <>
      {status !== 4 ? (
        <div
          className={"w-full flex flex-col gap-4 items-center justify-center"}
        >
          <img
            alt={"Instagram Guess Who Logo"}
            src={"./logo-text.png"}
            className={"w-5/6 md:w-1/2"}
          />
          <div className={"flex gap-4 items-center"}>
            {status === 0 && (
              <FriendUsernameInputSection
                isLoading={isLoading}
                setFriend={setFriend}
                handleClick={handleClick}
                error={error}
              />
            )}
            {status === 1 && (
              <CreateJoinRoomSection
                buttonText={buttonText}
                handleBack={returnToMain}
                handleJoinRoom={handleJoinRoom}
                roomCode={roomCode}
                setFriendRoomCode={setFriendRoomCode}
                error={error}
              />
            )}
          </div>
        </div>
      ) : (
        <GameController
          ref={gameControllerRef}
          friend={friend}
          conn={conn}
          initialRole={gameRole}
          returnToMain={returnToMain}
        />
      )}
    </>
  );
}
