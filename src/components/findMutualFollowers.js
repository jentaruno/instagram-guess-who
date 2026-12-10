import browser from "webextension-polyfill";

function openInstagramTab(startRequest, onReceiveMessage, onError, timeoutMessage) {
  let tabId;
  let timeout;
  let finished = false;
  let sendRequest;

  function cleanup(closeTab = true) {
    if (finished) return;
    finished = true;
    clearTimeout(timeout);
    browser.runtime.onMessage.removeListener(listener);
    browser.tabs.onRemoved.removeListener(tabRemovedListener);
    if (closeTab && tabId !== undefined) {
      browser.tabs.remove(tabId).catch((error) => {
        console.warn("Could not close Instagram tab", error);
      });
    }
  }

  function fail(error, closeTab = true) {
    if (finished) return;
    cleanup(closeTab);
    onError(error);
  }

  function resetTimeout(duration = 20000) {
    clearTimeout(timeout);
    timeout = setTimeout(() => fail(timeoutMessage), duration);
  }
  
  function tabRemovedListener(removedTabId) {
    if (tabId === undefined || removedTabId !== tabId) return;
    fail("Instagram tab was closed before loading finished.", false);
  }

  function listener(request, sender) {
    if (tabId === undefined || sender.tab?.id !== tabId) return;
    if (request.type === "ready") {
      sendRequest = (data) =>
        browser.tabs.sendMessage(tabId, data).catch((error) => {
          fail(error.message);
        });
      resetTimeout();
      sendRequest(startRequest);
      return;
    }
    if (request.type === "progress") {
      resetTimeout(30000);
      return;
    }
    if (request.type === "error") {
      fail(request.error);
      return;
    }

    try {
      if (onReceiveMessage(request, sendRequest)) cleanup();
      else resetTimeout();
    } catch (error) {
      fail(error.message);
    }
  }

  browser.runtime.onMessage.addListener(listener);
  browser.tabs.onRemoved.addListener(tabRemovedListener);
  resetTimeout(10000);
  browser.tabs
    .create({ url: "https://instagram.com", active: false })
    .then((tab) => {
      tabId = tab.id;
      if (finished) {
        browser.tabs.remove(tabId).catch((error) => {
          console.warn("Could not close Instagram tab", error);
        });
      } else if (tabId === undefined) {
        fail("Could not open an Instagram tab.");
      }
    })
    .catch((error) => fail(error.message));

  return cleanup;
}

export function checkApprovedFollowers(username, handleResponse, handleError) {
  const onReceiveRelationship = (request) => {
    if (request.type !== "relationship") return false;
    if (!request.approved) {
      handleError(
        "You and your friend must follow each other, and both follow requests must be approved.",
      );
    } else {
      handleResponse(request.username);
    }
    return true;
  };

  const normalizedUsername = String(username ?? "").trim().toLowerCase();
  return openInstagramTab(
    { msg: "check-relationship", username: normalizedUsername },
    onReceiveRelationship,
    handleError,
    "Instagram tab timed out. Please wait a few seconds and try again.",
  );
}

export function loadFollowers(onReceivePage, onComplete, handleError) {
  const onReceiveFollowersPage = (request, sendRequest) => {
    if (request.type !== "followers-page") return false;
    onReceivePage(request.followers);
    if (!request.nextMaxId) {
      onComplete();
      return true;
    }
    sendRequest({
      msg: "get-followers-page",
      cursor: request.nextMaxId,
    });
    return false;
  };

  return openInstagramTab(
    { msg: "get-followers-page", cursor: null },
    onReceiveFollowersPage,
    handleError,
    "Getting followers from Instagram timed out. Please wait a few seconds and try again.",
  );
}
