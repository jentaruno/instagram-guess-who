import browser from "webextension-polyfill";

const errorName = "IgError";

function runOnPageLoad() {
  browser.runtime.sendMessage({ type: "ready" });
}

if (document.readyState !== "loading") {
  runOnPageLoad();
} else {
  document.addEventListener("DOMContentLoaded", runOnPageLoad);
}

browser.runtime.onMessage.addListener((data) => {
  if (data.msg === "check-relationship") {
    checkRelationship(data.username);
  } else if (data.msg === "get-followers-page") {
    getFollowersPage(data.cursor);
  }
});

// #region Check that user and peer are mutual followers

function normalizeUsername(username) {
  return String(username ?? "").trim().toLowerCase();
}

async function isInRelationshipList(userId, username, list, headers) {
  const normalizedUsername = normalizeUsername(username);
  const url = new URL(
    `https://www.instagram.com/api/v1/friendships/${encodeURIComponent(
      userId
    )}/${list}/`
  );
  url.searchParams.set("count", "50");
  url.searchParams.set("query", normalizedUsername);
  if (list === "followers") {
    url.searchParams.set("search_surface", "follow_list_page");
  }

  const response = await fetch(url, { headers, credentials: "include" });
  const data = await parseBrowserConsoleResponse(response, `${list} lookup`);
  if (!Array.isArray(data.users)) {
    throw new Error(`Instagram returned an invalid ${list} response.`);
  }
  return data.users.some(
    (user) => normalizeUsername(user.username) === normalizedUsername
  );
}

async function checkRelationship(username) {
  try {
    browser.runtime.sendMessage({ type: "progress" });
    const normalizedUsername = normalizeUsername(username);
    const ownUsername = normalizeUsername(await getOwnUsername());
    if (!normalizedUsername) {
      throw new Error("Enter a valid Instagram username.");
    }
    if (normalizedUsername === ownUsername) {
      const error = new Error("Enter a friend's Instagram username, not your own.");
      error.name = errorName;
      throw error;
    }

    const userId = getCookie("ds_user_id");
    const headers = getHeaders();
    const [youFollowThem, theyFollowYou] = await Promise.all([
      isInRelationshipList(userId, normalizedUsername, "following", headers),
      isInRelationshipList(userId, normalizedUsername, "followers", headers),
    ]);
    browser.runtime.sendMessage({
      type: "relationship",
      username: ownUsername,
      approved: youFollowThem && theyFollowYou,
    });
  } catch (error) {
    browser.runtime.sendMessage({
      type: "error",
      error:
        error.name === errorName
          ? error.message
          : `Could not verify the Instagram follow relationship. ${error.message}`,
    });
  }
}

// #endregion

// #region Get user's followers

async function getFollowersPage(cursor) {
  try {
    browser.runtime.sendMessage({ type: "progress" });
    const userId = getCookie("ds_user_id");
    if (!userId) {
      throw new Error(
        "Could not read your Instagram account cookie. Please log in and try again."
      );
    }
    const url = new URL(
      `https://www.instagram.com/api/v1/friendships/${encodeURIComponent(
        userId
      )}/followers/`
    );
    url.searchParams.set("count", "50");
    if (cursor) url.searchParams.set("max_id", cursor);

    const response = await fetch(url, {
      headers: getHeaders(),
      credentials: "include",
    });
    const data = await parseBrowserConsoleResponse(response, "followers");
    if (!Array.isArray(data.users)) {
      throw new Error("Instagram returned an invalid followers response.");
    }

    const followers = data.users
      .filter((user) => user.pk != null || user.id != null)
      .map((user) => ({
        id: String(user.pk ?? user.id),
        username: user.username,
        full_name: user.full_name,
        profile_pic: user.profile_pic_url,
      }));
    browser.runtime.sendMessage({
      type: "followers-page",
      followers,
      nextMaxId: data.next_max_id ?? null,
    });
  } catch (error) {
    browser.runtime.sendMessage({
      type: "error",
      error: `Could not load your Instagram followers. ${error.message}`,
    });
  }
}

// #endregion

// #region Helpers

async function getOwnUsername() {
  const response = await fetch("https://www.instagram.com/accounts/edit/", {
    credentials: "include",
  });
  const text = await response.text();
  const username = text.match(/"username":"(.*?)"/)?.[1];
  if (!username) throw new Error("Could not determine your Instagram username.");
  return username;
}

function getCookie(name) {
  return document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

function getHeaders() {
  const csrfToken = getCookie("csrftoken");
  if (!getCookie("ds_user_id") || !csrfToken) {
    throw new Error(
      "Could not read Instagram account cookies. Please log in and try again."
    );
  }
  return {
    accept: "application/json",
    "x-ig-app-id": "936619743392459",
    "x-csrftoken": csrfToken,
    "x-requested-with": "XMLHttpRequest",
  };
}

async function parseBrowserConsoleResponse(response, operation) {
  const body = await response.text();
  if (!response.ok) {
    throw new Error(
      `Instagram ${operation} request failed (${response.status})${
        body ? `: ${body.slice(0, 500)}` : ""
      }`
    );
  }
  try {
    return JSON.parse(body);
  } catch {
    if (body.trimStart().startsWith("<")) {
      throw new Error(
        `Instagram returned a webpage instead of ${operation} API data (${response.status}, ${response.url}). Please make sure you're logged in to Instagram and try again.`
      );
    }
    throw new Error(
      `Instagram returned invalid response format for the ${operation} request (${response.status}).`
    );
  }
}

// #endregion