import { ProfileCard, ProfileCardSkeleton } from "./ProfileCard.jsx";
import { BackButton } from "./BackButton.jsx";
import GameMenuBar from "./GameMenuBar.jsx";
import {
  DEFAULT_NUM_SELECTIONS,
  getProfileKey,
} from "./selectionUtils.js";

export default function Game({
  friend,
  returnToMain,
  resetAll,
  profiles,
  toggleCard,
  onSelectionChange,
  followersError,
  isLoading,
}) {
  const toggleFullscreen = () => {
    const video = document.documentElement;
    if (!document.fullscreenElement) video.requestFullscreen();
    else document.exitFullscreen?.();
  };
  const normalizedFriend = String(friend ?? "").trim().toLowerCase();

  return (
    <div className={"m-4 flex flex-col items-start"}>
      <div
        className={
          "mb-4 w-full flex flex-col md:flex-row justify-between items-center"
        }
      >
        <div className={"flex flex-col md:flex-row md:gap-4 items-center"}>
          <div className={"flex flex-row md:contents mb-2"}>
            <BackButton
              onClick={() => {
                returnToMain();
                document.exitFullscreen?.();
              }}
            />
            <img
              alt={"Instagram Guess Who Logo"}
              src={"./logo-oneline.png"}
              className={"h-16 ml-2 md:ml-0"}
            />
          </div>
          <p className={"mb-1 ml-2 text-lg text-neutral-400"}>
            Playing with{" "}
            <a href={"https://instagram.com/" + normalizedFriend} target="_blank">
              {normalizedFriend}
            </a>
          </p>
        </div>
        <GameMenuBar
          profiles={profiles}
          onSelectionChange={onSelectionChange}
          resetAll={resetAll}
          toggleFullscreen={toggleFullscreen}
        />
      </div>
      {followersError && (
        <p className="mb-4 text-red-500" role="alert">
          {followersError}
        </p>
      )}
      <div
        className={
          "grid w-full grid-cols-3 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-8 gap-4"
        }
      >
        {profiles
          .filter((profile) => profile.selected)
          .map((profile, i) => (
            <ProfileCard
              key={getProfileKey(profile)}
              profile={profile}
              onClick={() => toggleCard(i)}
            />
          ))}
        {isLoading &&
          Array.from(
            {
              length: Math.max(
                0,
                DEFAULT_NUM_SELECTIONS -
                  profiles.filter((profile) => profile.selected).length
              ),
            },
            (_, index) => <ProfileCardSkeleton key={`loading-${index}`} />
          )}
      </div>
    </div>
  );
}
