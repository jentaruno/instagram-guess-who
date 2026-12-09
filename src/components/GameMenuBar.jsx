import { useEffect, useRef, useState } from "react";
import { SelectionModal } from "./modals/SelectionModal.jsx";
import { HelpModal } from "./modals/HelpModal.jsx";
import { QuestionModal } from "./modals/QuestionModal.jsx";
import { LiaUserEditSolid } from "react-icons/lia";
import { TbMessageQuestion, TbReload, TbUserQuestion } from "react-icons/tb";
import { BsQuestionCircle, BsThreeDots } from "react-icons/bs";
import { RandomFollowerModal } from "./modals/RandomFollowerModal.jsx";
import { AiOutlineFullscreen } from "react-icons/ai";
import { getProfileKey } from "./selectionUtils.js";

export default function GameMenuBar({
  profiles,
  onSelectionChange,
  resetAll,
  toggleFullscreen,
}) {
  const [showMoreMenu, setShowMoreMenu] = useState(false);
  const [showQuestionModal, setShowQuestionModal] = useState(false);
  const [showHelpModal, setShowHelpModal] = useState(false);
  const [showSelectionModal, setShowSelectionModal] = useState(false);
  const [showRandomFollowerModal, setShowRandomFollowerModal] = useState(false);
  const menuRef = useRef(null);
  const selectedProfiles = profiles.filter((profile) => profile.selected);

  useEffect(() => {
    const handleClickAway = (event) => {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setShowMoreMenu(false);
      }
    };

    document.addEventListener("pointerdown", handleClickAway);
    return () => document.removeEventListener("pointerdown", handleClickAway);
  }, []);

  const fullscreenButton = (
    <button
      title="Toggle Fullscreen"
      className={
        "p-0 border-none focus:outline-none bg-transparent hover:scale-110 transition-all duration-200"
      }
      onClick={toggleFullscreen}
      aria-label="Toggle Fullscreen"
    >
      <AiOutlineFullscreen size={24} />
    </button>
  );

  const randomQuestionButton = (
    <button
      title="Random Question"
      className={
        "p-0 border-none focus:outline-none bg-transparent hover:scale-110 transition-all duration-200"
      }
      onClick={() => setShowQuestionModal(true)}
      aria-label="Random Question"
    >
      <TbMessageQuestion size={24} />
    </button>
  );

  const helpButton = (
    <button
      title="Help"
      className={
        "p-0 border-none focus:outline-none bg-transparent hover:scale-110 transition-all duration-200"
      }
      onClick={() => setShowHelpModal(true)}
      aria-label="Help"
    >
      <BsQuestionCircle size={24} />
    </button>
  );

  const showMoreButton = (
    <div className="relative inline-block" ref={menuRef}>
      <button
        title="More"
        className={
          "p-0 border-none focus:outline-none bg-transparent align-middle hover:scale-110 transition-all duration-200"
        }
        onClick={() => setShowMoreMenu(!showMoreMenu)}
        aria-haspopup="menu"
        aria-expanded={showMoreMenu}
        aria-label="More"
      >
        <BsThreeDots size={24} />
      </button>
      {showMoreMenu && (
        <div
          className="origin-top-right absolute right-0 z-10 mt-2 w-56 rounded-md shadow-lg bg-white dark:bg-neutral-700 focus:outline-none"
          role="menu"
        >
          <div className="p-2" role="none">
            <a
              className="flex flex-row gap-2 block p-2 cursor-pointer text-black dark:text-white hover:text-black dark:hover:text-white hover:bg-neutral-600 rounded-md"
              role="menuitem"
              onClick={() => {
                setShowSelectionModal(true);
                setShowMoreMenu(false);
              }}
            >
              <LiaUserEditSolid size={24} />
              Select Users
            </a>
            <a
              className={`flex flex-row gap-2 block p-2 text-black dark:text-white rounded-md ${
                selectedProfiles.length
                  ? "cursor-pointer hover:text-black dark:hover:text-white hover:bg-neutral-600"
                  : "cursor-not-allowed opacity-50"
              }`}
              role="menuitem"
              aria-disabled={!selectedProfiles.length}
              onClick={() => {
                if (!selectedProfiles.length) return;
                setShowRandomFollowerModal(true);
                setShowMoreMenu(false);
              }}
            >
              <TbUserQuestion size={24} />
              Random Follower
            </a>
            <a
              className="flex flex-row gap-2 block p-2 cursor-pointer text-black dark:text-white hover:text-black dark:hover:text-white hover:bg-neutral-600 rounded-md"
              role="menuitem"
              onClick={() => {
                resetAll();
                setShowMoreMenu(false);
              }}
            >
              <TbReload size={24} />
              Reset All
            </a>
          </div>
        </div>
      )}
    </div>
  );

  return (
    <div className="relative">
      <div className={"flex flex-row gap-4 md:items-center"}>
        {fullscreenButton}
        {randomQuestionButton}
        {helpButton}
        {showMoreButton}
      </div>
      {showHelpModal && <HelpModal hideModal={() => setShowHelpModal(false)} />}
      {showQuestionModal && (
        <QuestionModal hideModal={() => setShowQuestionModal(false)} />
      )}
      {showSelectionModal && (
        <SelectionModal
          profiles={profiles}
          updateProfiles={(selections) => {
            onSelectionChange(
              profiles
                .filter((_, index) => selections[index])
                .map(getProfileKey)
            );
            setShowSelectionModal(false);
          }}
          hideModal={() => setShowSelectionModal(false)}
        />
      )}
      {showRandomFollowerModal && (
        <RandomFollowerModal
          profiles={selectedProfiles}
          hideModal={() => setShowRandomFollowerModal(false)}
        />
      )}
    </div>
  );
}
