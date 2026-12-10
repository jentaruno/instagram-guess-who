import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import Game from "./Game.jsx";
import { loadFollowers } from "./findMutualFollowers.js";
import {
  DEFAULT_NUM_SELECTIONS,
  getProfileKey,
} from "./selectionUtils.js";
import celebs from "../data/celebs.json";

export interface GameControllerHandle {
  resetFollowerState: (role: "host" | "client" | null) => void;
  setBoardFromUpdater: (updater: any[] | ((profiles: any[]) => any[])) => void;
  handlePeerData: (data: any, connection: any) => void;
}

interface GameControllerProps {
  friend: string;
  returnToMain: () => void;
  initialProfiles?: any[];
  conn?: {
    send: (data: any) => void;
  };
  initialRole?: "host" | "client" | null;
}

const GameController = forwardRef<GameControllerHandle, GameControllerProps>(
  function GameController(
    {
      friend,
      returnToMain,
      initialProfiles = [],
      conn,
      initialRole = null,
    },
    ref
  ) {
    const [profiles, setProfiles] = useState(initialProfiles);
    const [isLoading, setIsLoading] = useState(initialProfiles.length === 0);
    const [followersError, setFollowersError] = useState("");
    const profilesRef = useRef(profiles);
    const roleRef = useRef<"host" | "client" | null>(null);
    const connRef = useRef<any>(undefined);
    const followerListsRef = useRef({
      own: new Map(),
      peer: new Map(),
      ownComplete: false,
      peerComplete: false,
    });
    const boardRevisionRef = useRef(0);
    const lastBoardRevisionRef = useRef(-1);
    const selectionRevisionRef = useRef(0);
    const lastSelectionRevisionRef = useRef(-1);
    const preserveFollowerSelectionsRef = useRef(false);

    useEffect(() => {
      connRef.current = conn;
    }, [conn]);

    useEffect(() => {
      roleRef.current = initialRole;
    }, [initialRole]);

    function commitBoard(nextProfiles: any[]) {
      profilesRef.current = nextProfiles;
      setProfiles(nextProfiles);
    }

    function setBoardFromUpdater(
      updater: any[] | ((profiles: any[]) => any[])
    ) {
      const nextProfiles =
        typeof updater === "function" ? updater(profilesRef.current) : updater;
      commitBoard(nextProfiles);
    }

    function resetFollowerState(role: "host" | "client" | null) {
      roleRef.current = role;
      setFollowersError("");
      setIsLoading(role !== null);
      followerListsRef.current = {
        own: new Map(),
        peer: new Map(),
        ownComplete: false,
        peerComplete: false,
      };
      boardRevisionRef.current = 0;
      lastBoardRevisionRef.current = -1;
      selectionRevisionRef.current = 0;
      lastSelectionRevisionRef.current = -1;
      preserveFollowerSelectionsRef.current = false;
      commitBoard([]);
    }

    function mergeFollowerPage(target: Map<string, any>, followers: any[]) {
      followers.forEach((follower) => {
        const id = String(follower.id);
        target.set(id, { ...target.get(id), ...follower, id });
      });
    }

    function publishBoardSnapshot(board: any[], connection: any) {
      if (roleRef.current !== "host" || !connection) return;
      const mutuals = board
        .filter((profile) => !profile.isCeleb)
        .map(({ selected, enabled, ...profile }) => profile);
      connection.send({
        type: "board-snapshot",
        revision: ++boardRevisionRef.current,
        mutuals,
        selectedIds: board
          .filter((profile) => profile.selected)
          .map(getProfileKey),
        selectionRevision: selectionRevisionRef.current,
        complete:
          followerListsRef.current.ownComplete &&
          followerListsRef.current.peerComplete,
      });
    }

    function buildHostBoard(connection: any) {
      const followerLists = followerListsRef.current;
      const previousById = new Map(
        profilesRef.current.map((profile) => [getProfileKey(profile), profile])
      );
      const mutualEntries = [...followerLists.own.entries()]
        .filter(([id]) => followerLists.peer.has(id))
        .sort(([idA, profileA]: [string, any], [idB, profileB]: [string, any]) => {
          const nameOrder = profileA.username
            .toUpperCase()
            .localeCompare(profileB.username.toUpperCase());
          return nameOrder || idA.localeCompare(idB);
        });

      const mutuals = mutualEntries.map(([id, profile]: [string, any], index) => {
        const previous = previousById.get(getProfileKey(profile));
        const selected = preserveFollowerSelectionsRef.current
          ? (previous?.selected ?? false)
          : index < DEFAULT_NUM_SELECTIONS;
        return {
          ...profile,
          selected,
          enabled: previous?.enabled ?? true,
        };
      });
      if (
        !preserveFollowerSelectionsRef.current &&
        mutuals.filter((profile) => profile.selected).length >=
          DEFAULT_NUM_SELECTIONS
      ) {
        preserveFollowerSelectionsRef.current = true;
      }
      const celebrities = celebs.profiles.map((profile) => {
        const celebrity = { ...profile, isCeleb: true };
        const previous = previousById.get(getProfileKey(celebrity));
        return {
          ...celebrity,
          ...(previous ?? {}),
          isCeleb: true,
          enabled: previous?.enabled ?? true,
        };
      });
      const board = [...mutuals, ...celebrities];
      commitBoard(board);
      setIsLoading(
        !(
          followerLists.ownComplete &&
          followerLists.peerComplete
        )
      );
      publishBoardSnapshot(board, connection);
    }

    function applyBoardSnapshot(data: any) {
      if (
        roleRef.current !== "client" ||
        data.revision <= lastBoardRevisionRef.current
      ) {
        return;
      }
      lastBoardRevisionRef.current = data.revision;
      const selectionChanged =
        data.selectionRevision > lastSelectionRevisionRef.current;
      lastSelectionRevisionRef.current = data.selectionRevision;
      const selectedIds = new Set(data.selectedIds);
      const previousById = new Map(
        profilesRef.current.map((profile) => [getProfileKey(profile), profile])
      );
      const mutuals = data.mutuals.map((profile: any) => {
        const key = getProfileKey(profile);
        const previous = previousById.get(key);
        return {
          ...profile,
          selected: selectedIds.has(key),
          enabled: selectionChanged ? true : (previous?.enabled ?? true),
        };
      });
      const celebrities = celebs.profiles.map((profile) => {
        const celebrity = { ...profile, isCeleb: true };
        const previous = previousById.get(getProfileKey(celebrity));
        return {
          ...celebrity,
          ...(previous ?? {}),
          isCeleb: true,
          selected: selectedIds.has(getProfileKey(celebrity)),
          enabled: previous?.enabled ?? true,
        };
      });
      commitBoard([...mutuals, ...celebrities]);
      setIsLoading(data.complete !== true);
    }

    function handleOwnFollowersPage(followers: any[], connection: any) {
      mergeFollowerPage(followerListsRef.current.own, followers);
      if (roleRef.current === "host") buildHostBoard(connection);
    }

    function handleOwnFollowersComplete(connection: any) {
      followerListsRef.current.ownComplete = true;
      if (roleRef.current === "host") buildHostBoard(connection);
    }

    function handlePeerData(data: any, connection: any) {
      if (data?.type === "followers-page") {
        mergeFollowerPage(followerListsRef.current.peer, data.followers);
        if (roleRef.current === "host") buildHostBoard(connection);
      } else if (data?.type === "followers-complete") {
        followerListsRef.current.peerComplete = true;
        if (roleRef.current === "host") buildHostBoard(connection);
      } else if (data?.type === "selection-request") {
        if (roleRef.current !== "host" || !Array.isArray(data.selectedIds)) {
          return;
        }
        preserveFollowerSelectionsRef.current = true;
        selectionRevisionRef.current += 1;
        const selected = new Set(data.selectedIds);
        const board = profilesRef.current.map((profile) => ({
          ...profile,
          enabled: true,
          selected: selected.has(getProfileKey(profile)),
        }));
        commitBoard(board);
        publishBoardSnapshot(board, connection);
      } else if (data?.type === "board-snapshot") {
        applyBoardSnapshot(data);
      }
    }

    useImperativeHandle(ref, () => ({
      resetFollowerState,
      setBoardFromUpdater,
      handlePeerData,
    }));

    useEffect(() => {
      if (!conn) return;
      setFollowersError("");
      let active = true;
      const cancelLoading = loadFollowers(
        (followers: any[]) => {
          if (!active) return;
          handleOwnFollowersPage(followers, conn);
          conn.send({ type: "followers-page", followers });
        },
        () => {
          if (!active) return;
          handleOwnFollowersComplete(conn);
          conn.send({ type: "followers-complete" });
        },
        (error: string) => {
          if (active) {
            setFollowersError(error);
            setIsLoading(false);
          }
        }
      );
      return () => {
        active = false;
        cancelLoading();
      };
    }, [conn, setFollowersError]);

    function handleToggleCard(index: number) {
      let numSelected = 0;
      const board = profilesRef.current.map((profile) => {
        const newProfile =
          profile.selected && numSelected === index
            ? { ...profile, enabled: !profile.enabled }
            : profile;
        if (profile.selected) numSelected += 1;
        return newProfile;
      });
      commitBoard(board);
    }

    function handleResetAll() {
      commitBoard(
        profilesRef.current.map((profile) => ({
          ...profile,
          enabled: true,
        }))
      );
    }

    function handleSelectionChange(selectedIds: string[]) {
      if (roleRef.current === "client") {
        connRef.current?.send({
          type: "selection-request",
          selectedIds,
        });
        return;
      }

      preserveFollowerSelectionsRef.current = true;
      selectionRevisionRef.current += 1;
      const selected = new Set(selectedIds);
      const board = profilesRef.current.map((profile) => ({
        ...profile,
        enabled: true,
        selected: selected.has(getProfileKey(profile)),
      }));
      commitBoard(board);
      publishBoardSnapshot(board, connRef.current);
    }

    return (
      <Game
        friend={friend}
        returnToMain={returnToMain}
        resetAll={handleResetAll}
        profiles={profiles}
        toggleCard={handleToggleCard}
        onSelectionChange={handleSelectionChange}
        followersError={followersError}
        isLoading={isLoading}
      />
    );
  }
);

export default GameController;
