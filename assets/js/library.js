import { supabase, isConfigured, MEDIA_BUCKET } from "./supabase.js";

const $ = selector => document.querySelector(selector);
const grid = $("#album-grid");
const audio = $("#audio");
const player = $("#player");
const playButton = $("#play-pause");
const seek = $("#seek");
const currentTime = $("#current-time");
const totalTime = $("#total-time");
let albums = [];
let visibleAlbums = [];
let activeAlbum = null;
let activeTrack = null;
let queue = [];
let queueIndex = -1;
let activeFilter = "All";
let searchTerm = "";
const mediaCache = new Map();

const timeLabel = value => {
  if (!Number.isFinite(value) || value < 0) return "0:00";
  return `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, "0")}`;
};

async function signedMediaUrl(path) {
  if (!path) return null;
  if (mediaCache.has(path)) return mediaCache.get(path);
  const { data, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrl(path, 3600);
  if (error) throw error;
  mediaCache.set(path, data.signedUrl);
  return data.signedUrl;
}

function setArtwork(container, url, title = "") {
  container.replaceChildren();
  if (url) {
    const image = document.createElement("img");
    image.src = url;
    image.alt = title ? `${title} artwork` : "Release artwork";
    image.loading = "lazy";
    container.append(image);
  } else {
    const fallback = document.createElement("span");
    fallback.className = "art-fallback";
    fallback.textContent = "M";
    container.append(fallback);
  }
}

async function loadArtwork(container, path, title) {
  try { setArtwork(container, path ? await signedMediaUrl(path) : null, title); }
  catch (error) { console.error("Artwork could not be loaded:", error); setArtwork(container, null, title); }
}

function updatePlayButton(playing) {
  playButton.textContent = playing ? "Ⅱ" : "▶";
  playButton.setAttribute("aria-label", playing ? "Pause" : "Play");
}

async function playTrack(track, album, trackQueue = null, index = -1) {
  try {
    const url = await signedMediaUrl(track.audio_path);
    activeTrack = track;
    activeAlbum = album;
    if (trackQueue) { queue = trackQueue; queueIndex = index; }
    else { queue = album.tracks || [track]; queueIndex = queue.findIndex(item => item.id === track.id); }
    audio.src = url;
    $("#player-title").textContent = track.title;
    $("#player-album").textContent = album.title;
    await loadArtwork($("#player-art"), album.artwork_path, album.title);
    player.classList.remove("hidden");
    await audio.play();
    updatePlayButton(true);
  } catch (error) {
    console.error(error);
    alert(`This track could not be played: ${error.message || "Please check the published media permissions."}`);
  }
}

function makeAlbumCard(album, index) {
  const card = document.createElement("article");
  card.className = "album-card";
  card.style.animationDelay = `${Math.min(index * 35, 280)}ms`;
  card.setAttribute("tabindex", "0");
  card.setAttribute("role", "button");
  card.setAttribute("aria-label", `Open ${album.title}`);
  const cover = document.createElement("div");
  cover.className = "album-cover-wrap";
  const coverFallback = document.createElement("span");
  coverFallback.className = "album-cover-fallback";
  coverFallback.textContent = "M";
  cover.append(coverFallback);
  if (album.artwork_path) {
    signedMediaUrl(album.artwork_path).then(url => {
      const image = document.createElement("img");
      image.className = "album-cover";
      image.src = url;
      image.alt = `${album.title} artwork`;
      image.loading = "lazy";
      cover.prepend(image);
      coverFallback.remove();
    }).catch(error => console.error("Artwork could not be loaded:", error));
  }
  const overlay = document.createElement("div");
  overlay.className = "album-card-overlay";
  const play = document.createElement("button");
  play.type = "button";
  play.className = "album-card-play";
  play.textContent = "▶";
  play.setAttribute("aria-label", `Play ${album.title}`);
  play.addEventListener("click", event => {
    event.stopPropagation();
    if (album.tracks?.length) playTrack(album.tracks[0], album, album.tracks, 0);
    else openAlbum(album);
  });
  overlay.append(play);
  cover.append(overlay);
  const copy = document.createElement("div");
  copy.className = "album-card-copy";
  const title = document.createElement("h3");
  title.textContent = album.title;
  const meta = document.createElement("p");
  meta.className = "album-card-meta";
  const date = album.release_date ? new Date(`${album.release_date}T12:00:00`).getFullYear() : "";
  meta.textContent = [album.release_type || "Release", date, `${album.tracks?.length || 0} tracks`].filter(Boolean).join(" · ");
  copy.append(title, meta);
  card.append(cover, copy);
  const open = () => openAlbum(album);
  card.addEventListener("click", open);
  card.addEventListener("keydown", event => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); open(); } });
  return card;
}

function renderAlbums() {
  const normalized = searchTerm.toLowerCase();
  visibleAlbums = albums.filter(album => {
    const matchesFilter = activeFilter === "All" || album.release_type === activeFilter;
    const matchesSearch = !normalized || `${album.title} ${album.description || ""} ${album.release_type || ""} ${(album.tracks || []).map(track => track.title).join(" ")}`.toLowerCase().includes(normalized);
    return matchesFilter && matchesSearch;
  });
  grid.replaceChildren();
  visibleAlbums.forEach((album, index) => grid.append(makeAlbumCard(album, index)));
  $("#empty-state").classList.toggle("hidden", visibleAlbums.length > 0);
}

async function openAlbum(album) {
  activeAlbum = album;
  $("#detail-title").textContent = album.title;
  $("#detail-type").textContent = (album.release_type || "Release").toUpperCase();
  $("#detail-description").textContent = album.description || "A release from Misstpeek’s music library.";
  const date = album.release_date ? new Date(`${album.release_date}T12:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) : "Release date not set";
  $("#detail-meta").textContent = `${date}  ·  ${album.tracks.length} tracks`;
  $("#detail-track-count").textContent = `${album.tracks.length} TRACKS`;
  await loadArtwork($("#detail-art"), album.artwork_path, album.title);
  const list = $("#detail-tracks");
  list.replaceChildren();
  album.tracks.forEach((track, index) => {
    const row = document.createElement("div");
    row.className = "detail-track";
    const number = document.createElement("span");
    number.className = "track-number";
    number.textContent = String(index + 1).padStart(2, "0");
    const title = document.createElement("span");
    title.className = "track-title";
    title.textContent = track.title;
    const duration = document.createElement("span");
    duration.className = "track-duration";
    duration.textContent = timeLabel(track.duration_seconds);
    const play = document.createElement("button");
    play.className = "track-play";
    play.type = "button";
    play.textContent = "▶";
    play.setAttribute("aria-label", `Play ${track.title}`);
    play.addEventListener("click", () => playTrack(track, album, album.tracks, index));
    row.append(number, title, duration, play);
    list.append(row);
  });
  $("#album-detail").classList.remove("hidden");
  $("#album-detail").scrollIntoView({ behavior: "smooth", block: "start" });
}

function showFeatured(album) {
  if (!album) return;
  $("#featured-title").textContent = album.title;
  $("#featured-meta").textContent = `${album.release_type || "Release"} · ${album.tracks.length} tracks`;
  $("#featured-description").textContent = album.description || "Listen to this release from the Misstpeek music library.";
  loadArtwork($("#featured-art"), album.artwork_path, album.title);
  $("#featured-play").onclick = () => album.tracks.length ? playTrack(album.tracks[0], album, album.tracks, 0) : openAlbum(album);
}

async function loadLibrary() {
  if (!isConfigured) {
    grid.innerHTML = '<div class="loading-state">Connect your Supabase project in assets/js/supabase.js to load the catalogue.</div>';
    return;
  }
  const { data, error } = await supabase.from("albums")
    .select("id,title,description,release_type,release_date,artwork_path,tracks(id,title,audio_path,track_number,duration_seconds)")
    .eq("status", "published")
    .order("release_date", { ascending: false });
  if (error) {
    console.error(error);
    grid.textContent = "The music library could not be loaded. Please try again later.";
    return;
  }
  albums = (data || []).map(album => ({ ...album, tracks: (album.tracks || []).sort((a, b) => a.track_number - b.track_number) }));
  $("#album-count").textContent = String(albums.length).padStart(2, "0");
  if (albums.length) showFeatured(albums[0]);
  else {
    $("#featured-title").textContent = "Your next favourite starts here.";
    $("#featured-meta").textContent = "THE MISSTPEEK MUSIC LIBRARY";
  }
  renderAlbums();
}

$("#filters").addEventListener("click", event => {
  const button = event.target.closest("[data-filter]");
  if (!button) return;
  activeFilter = button.dataset.filter;
  $("#filters").querySelectorAll(".filter-chip").forEach(chip => chip.classList.toggle("is-selected", chip === button));
  renderAlbums();
});

$("#library-search").addEventListener("input", event => { searchTerm = event.target.value.trim(); renderAlbums(); });
$(".view-switch").addEventListener("click", event => {
  const button = event.target.closest("[data-view]");
  if (!button) return;
  grid.classList.toggle("list-view", button.dataset.view === "list");
  $(".view-switch").querySelectorAll(".view-button").forEach(item => item.classList.toggle("is-selected", item === button));
});
$("#close-detail").addEventListener("click", () => { $("#album-detail").classList.add("hidden"); $("#releases").scrollIntoView({ behavior: "smooth" }); });
$("#detail-play").addEventListener("click", () => { if (activeAlbum?.tracks?.length) playTrack(activeAlbum.tracks[0], activeAlbum, activeAlbum.tracks, 0); });
playButton.addEventListener("click", async () => {
  if (!audio.src) return;
  if (audio.paused) { try { await audio.play(); updatePlayButton(true); } catch (error) { console.error(error); } }
  else { audio.pause(); updatePlayButton(false); }
});
function playRelative(offset) {
  if (!queue.length || queueIndex < 0) return;
  const nextIndex = (queueIndex + offset + queue.length) % queue.length;
  const track = queue[nextIndex];
  playTrack(track, activeAlbum, queue, nextIndex);
}
$("#previous-track").addEventListener("click", () => playRelative(-1));
$("#next-track").addEventListener("click", () => playRelative(1));
$("#player-close").addEventListener("click", () => { audio.pause(); audio.removeAttribute("src"); player.classList.add("hidden"); updatePlayButton(false); });
audio.addEventListener("timeupdate", () => {
  seek.value = audio.duration ? (audio.currentTime / audio.duration) * 100 : 0;
  currentTime.textContent = timeLabel(audio.currentTime);
  totalTime.textContent = timeLabel(audio.duration);
});
seek.addEventListener("input", () => { if (audio.duration) audio.currentTime = (Number(seek.value) / 100) * audio.duration; });
audio.addEventListener("ended", () => queueIndex < queue.length - 1 ? playRelative(1) : updatePlayButton(false));
audio.addEventListener("pause", () => updatePlayButton(false));
audio.addEventListener("play", () => updatePlayButton(true));
document.addEventListener("keydown", event => {
  if (event.key === "/" && !["INPUT", "TEXTAREA"].includes(document.activeElement.tagName)) { event.preventDefault(); $("#library-search").focus(); }
  if (event.key === "Escape" && document.activeElement === $("#library-search")) { $("#library-search").blur(); }
});
$("#year").textContent = new Date().getFullYear();
loadLibrary();
