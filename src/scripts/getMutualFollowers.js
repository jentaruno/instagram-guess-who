import browser from "webextension-polyfill";

const errorName = "IgError";

// run when instagram page loads to communicate back to page that we're ready
function runOnPageLoad() {
  console.log("loaded");
  browser.runtime.sendMessage({ type: "ready" });
}

if (document.readyState !== "loading") {
  runOnPageLoad();
} else {
  document.addEventListener("DOMContentLoaded", runOnPageLoad);
}

browser.runtime.onMessage.addListener((data) => {
  if (data.msg === "get-mutuals") {
    console.log("hi");
    getMutuals(data.username);
  }
});

async function imageUrlToBase64(url) {
  const response = await fetch(url);
  console.log(response);
  const blob = await response.blob();
  return new Promise((onSuccess) => {
    const reader = new FileReader();
    reader.onload = function () {
      onSuccess(this.result);
    };
    reader.readAsDataURL(blob);
  });
}

async function getOwnUsername() {
  try {
    return fetch("https://www.instagram.com/accounts/edit/", {
      credentials: "include",
    })
      .then((response) => response.text())
      .then((text) => {
        return text.match(/"username":"(.*?)"/)?.[1];
      });
  } catch (err) {
    const e = new Error(`Error while getting own username: ${err.message}`);
    e.name = errorName;
    throw e;
  }
}

async function getFriendUserId(username, ownUsername) {
  if (username === ownUsername) {
    // throw error for trying your own username
    const e = new Error("Enter a friend's Instagram username, not your own.");
    e.name = errorName;
    throw e;
  }

  const urls = [
    `https://www.instagram.com/${username}/embed/`,
    `https://www.instagram.com/${username}/`,
  ];

  // patterns Instagram has used for the numeric id, most specific first
  const patterns = [
    new RegExp(`"id":"(\\d+)","username":"${username}"`, "i"),
    new RegExp(`"username":"${username}"[^{}]{0,200}?"id":"(\\d+)"`, "i"),
    /"profile_id":"(\d+)"/,
    /"user_id":"(\d+)"/,
    /"target_id":"(\d+)"/,
    /profilePage_(\d+)/,
    /"owner":\{"id":"(\d+)"/,
  ];

  for (const url of urls) {
    try {
      const res = await fetch(url, { credentials: "include" });
      if (res.status === 404) {
        const e = new Error(
          `Failed to find user "${username}", did you make a typo?".`
        );
        e.name = errorName;
        throw e;
      }
      const html = await res.text();
      for (const re of patterns) {
        const m = html.match(re);
        if (m) return { exists: true, id: m[1], source: url, pattern: String(re) };
      }
    } catch (e) {
      console.warn("failed:", url, e);
    }
  }

  const e = new Error(
    `Failed to get the Instagram ID for "${username}".`
  );
  e.name = errorName;
  throw e;
}

function getCookie(name) {
  return document.cookie
    .split("; ")
    .find((cookie) => cookie.startsWith(`${name}=`))
    ?.slice(name.length + 1);
}

async function getFollowers(userId, headers) {
  const followers = [];
  let maxId = null;
  const seenCursors = new Set();

  do {
    browser.runtime.sendMessage({ type: "progress" });

    const url = new URL(
      `https://www.instagram.com/api/v1/friendships/${encodeURIComponent(
        userId
      )}/followers/`
    );
    url.searchParams.set("count", "50");
    if (maxId) {
      if (seenCursors.has(maxId)) {
        throw new Error("Instagram returned a repeated followers page cursor.");
      }
      seenCursors.add(maxId);
      url.searchParams.set("max_id", maxId);
    }

    const response = await fetch(url, {
      headers,
      credentials: "include",
    });
    if (!response.ok) {
      const body = (await response.text()).slice(0, 500);
      throw new Error(
        `Instagram followers request failed (${response.status})${
          body ? `: ${body}` : ""
        }`
      );
    }

    const data = await response.json();
    if (!Array.isArray(data.users)) {
      throw new Error("Instagram returned an invalid followers response.");
    }

    followers.push(
      ...data.users
        .filter((user) => user.pk != null || user.id != null)
        .map((user) => ({
          id: String(user.pk ?? user.id),
          username: user.username,
          full_name: user.full_name,
          profile_pic_url: user.profile_pic_url,
        }))
    );
    maxId = data.next_max_id ?? null;
  } while (maxId);

  return followers;
}

async function getMutuals(username) {
  try {
    console.log(`Process started! Give it a couple of seconds`);
    browser.runtime.sendMessage({ type: "progress" });

    const ownUsername = await getOwnUsername();
    const friend = await getFriendUserId(username, ownUsername);
    const ownUserId = getCookie("ds_user_id");
    const csrfToken = getCookie("csrftoken");
    if (!ownUserId || !csrfToken) {
      throw new Error(
        "Could not read Instagram account cookies. Please log in and try again."
      );
    }

    const headers = {
      "x-ig-app-id": "936619743392459",
      "x-csrftoken": csrfToken,
      "x-requested-with": "XMLHttpRequest",
    };
    const ownFollowers = await getFollowers(ownUserId, headers);
    const friendFollowers = await getFollowers(friend.id, headers);
    const friendFollowerIds = new Set(
      friendFollowers.map((follower) => follower.id)
    );
    const mutualUsers = ownFollowers.filter((follower) =>
      friendFollowerIds.has(follower.id)
    );
    browser.runtime.sendMessage({ type: "progress" });
    const mutualFollowers = await Promise.all(
      mutualUsers.map(async (user) => ({
        username: user.username,
        full_name: user.full_name,
        id: user.id,
        profile_pic: await imageUrlToBase64(user.profile_pic_url),
      }))
    );
    mutualFollowers.sort((a, b) => {
      const nameA = a.username.toUpperCase(); // Ignore case for comparison
      const nameB = b.username.toUpperCase();

      if (nameA < nameB) {
        return -1;
      }
      if (nameA > nameB) {
        return 1;
      }
      return 0;
    });

    console.log(mutualFollowers);

    // send extension filtered mutuals from the page
    browser.runtime.sendMessage({
      type: "mutuals",
      mutuals: mutualFollowers,
      username: ownUsername,
    });

    console.log("Done with getting mutuals!");
  } catch (err) {
    if (err.name === errorName) {
      browser.runtime.sendMessage({ type: "error", error: err.message });
    } else {
      browser.runtime.sendMessage({
        type: "error",
        error: `Encountered an unknown error. ${err.name}: ${err.message}. Try again?`,
      });
    }
  }
}
