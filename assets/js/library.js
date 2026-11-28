import { supabase, isConfigured, MEDIA_BUCKET } from "./supabase.js";

const $ = selector => document.querySelector(selector);
const audio = $("#audio");
const player = $("#player");
const playButton = $("#play-pause");
const seek = $("#seek");
const mediaCache = new Map();
const FAV_KEY = "misstpeeks-vault-favourites";
const RECENT_KEY = "misstpeeks-vault-recent";
let albums = [];
let visibleAlbums = [];
let activeAlbum = null;
let activeTrack = null;
let queue = [];
let queueIndex = -1;
let currentPage = "home";
let activeFilter = "All";
let searchTerm = "";
let sortMode = "newest";
let shuffle = false;
let repeat = false;

const timeLabel = value => {
  if (!Number.isFinite(value) || value < 0) return "0:00";
  return `${Math.floor(value / 60)}:${String(Math.floor(value % 60)).padStart(2, "0")}`;
};
const favourites = () => { try { return JSON.parse(localStorage.getItem(FAV_KEY) || "[]"); } catch { return []; } };
const saveFavourites = values => localStorage.setItem(FAV_KEY, JSON.stringify(values));
const isFavourite = id => favourites().includes(id);

async function signedUrl(path) {
  if (!path) return null;
  if (mediaCache.has(path)) return mediaCache.get(path);
  const { data, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrl(path, 3600);
  if (error) throw error;
  mediaCache.set(path, data.signedUrl);
  return data.signedUrl;
}

function artwork(container, url, title = "") {
  container.replaceChildren();
  if (!url) {
    const fallback = document.createElement("span");
    fallback.className = "art-fallback";
    fallback.textContent = "M";
    container.append(fallback);
    return;
  }
  const image = document.createElement("img");
  image.src = url;
  image.alt = title ? `${title} artwork` : "Album artwork";
  image.loading = "lazy";
  container.append(image);
}
async function loadArtwork(container, path, title) {
  try { artwork(container, path ? await signedUrl(path) : null, title); }
  catch (error) { console.error("Artwork unavailable:", error); artwork(container, null, title); }
}
function albumDate(album) {
  return album.release_date ? new Date(`${album.release_date}T12:00:00`) : null;
}
function metaLine(album) {
  const date = albumDate(album);
  return [album.release_type || "Release", date && !Number.isNaN(date.valueOf()) ? date.getFullYear() : null, `${album.tracks?.length || 0} tracks`].filter(Boolean).join(" · ");
}
function toggleFavourite(album) {
  if (!album) return;
  const next = favourites();
  const exists = next.includes(album.id);
  saveFavourites(exists ? next.filter(id => id !== album.id) : [...next, album.id]);
  updateFavouriteButtons();
  renderFavourites();
}
function updateFavouriteButtons() {
  const saved = !!activeAlbum && isFavourite(activeAlbum.id);
  $("#player-favourite").textContent = saved ? "★" : "☆";
  $("#rail-favourite").textContent = saved ? "★" : "☆";
  $("#modal-favourite").textContent = activeAlbum && isFavourite(activeAlbum.id) ? "★" : "☆";
  $("#player-favourite").classList.toggle("is-saved", saved);
  $("#rail-favourite").classList.toggle("is-saved", saved);
}
function setPlayingState(playing) {
  playButton.textContent = playing ? "Ⅱ" : "▶";
  playButton.setAttribute("aria-label", playing ? "Pause" : "Play");
  $("#rail-play").textContent = playing ? "Ⅱ" : "▶";
  $("#player-status").textContent = playing ? "PLAYING" : (activeTrack ? "PAUSED" : "READY");
}
function rememberTrack(track, album) {
  try {
    const recent = JSON.parse(localStorage.getItem(RECENT_KEY) || "[]").filter(item => item.id !== track.id);
    recent.unshift({ id: track.id, album_id: album.id, title: track.title, album: album.title });
    localStorage.setItem(RECENT_KEY, JSON.stringify(recent.slice(0, 20)));
  } catch {}
}
async function playTrack(track, album, trackQueue = null, index = -1) {
  try {
    const url = await signedUrl(track.audio_path);
    activeTrack = track;
    activeAlbum = album;
    queue = trackQueue || album.tracks || [track];
    queueIndex = index >= 0 ? index : queue.findIndex(item => item.id === track.id);
    audio.src = url;
    $("#player-title").textContent = track.title;
    $("#player-album").textContent = album.title;
    $("#rail-title").textContent = track.title;
    $("#rail-album").textContent = album.title;
    await Promise.all([
      loadArtwork($("#player-art"), album.artwork_path, album.title),
      loadArtwork($("#rail-art"), album.artwork_path, album.title)
    ]);
    player.classList.add("is-active");
    rememberTrack(track, album);
    updateFavouriteButtons();
    renderQueue();
    await audio.play();
    setPlayingState(true);
  } catch (error) {
    console.error(error);
    $("#player-status").textContent = "UNAVAILABLE";
    alert(`This track could not be played: ${error.message || "Check the published media permissions."}`);
  }
}
function playAlbum(album, random = false) {
  if (!album?.tracks?.length) return openAlbum(album);
  const tracks = [...album.tracks];
  if (random) {
    const first = Math.floor(Math.random() * tracks.length);
    const [start] = tracks.splice(first, 1);
    tracks.unshift(start);
  }
  playTrack(tracks[0], album, tracks, 0);
}
function renderQueue() {
  const list = $("#queue-list");
  list.replaceChildren();
  $("#queue-count").textContent = `${queue.length} TRACK${queue.length === 1 ? "" : "S"}`;
  if (!queue.length) {
    const empty = document.createElement("p");
    empty.className = "queue-empty";
    empty.textContent = "Your queue will appear here when you play an album.";
    list.append(empty);
    return;
  }
  queue.forEach((track, index) => {
    const row = document.createElement("button");
    row.type = "button";
    row.className = `queue-row${index === queueIndex ? " is-current" : ""}`;
    const num = document.createElement("span");
    num.className = "queue-number";
    num.textContent = String(index + 1).padStart(2, "0");
    const copy = document.createElement("span");
    copy.className = "queue-copy";
    const title = document.createElement("strong");
    title.textContent = track.title;
    const albumName = document.createElement("small");
    albumName.textContent = activeAlbum?.title || "";
    copy.append(title, albumName);
    row.append(num, copy);
    row.addEventListener("click", () => playTrack(track, activeAlbum, queue, index));
    list.append(row);
  });
}
function makeAlbumCard(album, index = 0, compact = false) {
  const card = document.createElement("article");
  card.className = compact ? "quick-card" : "album-card";
  card.style.animationDelay = `${Math.min(index * 30, 240)}ms`;
  const art = document.createElement("button");
  art.type = "button";
  art.className = compact ? "quick-art" : "album-art";
  art.setAttribute("aria-label", `Preview ${album.title}`);
  const fallback = document.createElement("span");
  fallback.className = "art-fallback";
  fallback.textContent = "M";
  art.append(fallback);
  if (album.artwork_path) signedUrl(album.artwork_path).then(url => artwork(art, url, album.title)).catch(() => {});
  art.addEventListener("click", () => openAlbum(album));
  const info = document.createElement("div");
  info.className = compact ? "quick-copy" : "album-copy";
  const title = document.createElement("h3");
  title.textContent = album.title;
  const meta = document.createElement("p");
  meta.textContent = compact ? (album.release_type || "Release") : metaLine(album);
  info.append(title, meta);
  const actions = document.createElement("div");
  actions.className = "album-card-actions";
  const favourite = document.createElement("button");
  favourite.type = "button";
  favourite.className = `card-star${isFavourite(album.id) ? " is-saved" : ""}`;
  favourite.textContent = isFavourite(album.id) ? "★" : "☆";
  favourite.setAttribute("aria-label", "Toggle favourite");
  favourite.addEventListener("click", event => { event.stopPropagation(); toggleFavourite(album); favourite.textContent = isFavourite(album.id) ? "★" : "☆"; favourite.classList.toggle("is-saved", isFavourite(album.id)); });
  const play = document.createElement("button");
  play.type = "button";
  play.className = "card-play";
  play.textContent = "▶";
  play.setAttribute("aria-label", `Play ${album.title}`);
  play.addEventListener("click", event => { event.stopPropagation(); playAlbum(album); });
  actions.append(favourite, play);
  if (compact) {
    card.append(art, info, play);
    card.addEventListener("click", event => { if (event.target !== play && event.target !== art) openAlbum(album); });
  } else {
    const body = document.createElement("button");
    body.type = "button";
    body.className = "album-card-body";
    body.append(info, actions);
    body.addEventListener("click", () => openAlbum(album));
    card.append(art, body);
  }
  return card;
}
function sortAlbums(list) {
  const copy = [...list];
  if (sortMode === "title") return copy.sort((a, b) => a.title.localeCompare(b.title));
  return copy.sort((a, b) => {
    const aDate = albumDate(a)?.valueOf() || 0;
    const bDate = albumDate(b)?.valueOf() || 0;
    return sortMode === "oldest" ? aDate - bDate : bDate - aDate;
  });
}
function filteredAlbums() {
  const term = searchTerm.toLowerCase();
  return sortAlbums(albums.filter(album => {
    const typeMatch = activeFilter === "All" || album.release_type === activeFilter;
    const text = `${album.title} ${album.description || ""} ${album.release_type || ""} ${(album.tracks || []).map(track => track.title).join(" ")}`.toLowerCase();
    return typeMatch && (!term || text.includes(term));
  }));
}
function renderMainGrid() {
  visibleAlbums = filteredAlbums();
  const grid = $("#album-grid");
  grid.replaceChildren();
  visibleAlbums.forEach((album, index) => grid.append(makeAlbumCard(album, index)));
  $("#empty-state").classList.toggle("hidden", visibleAlbums.length > 0);
  $("#collection-heading").textContent = searchTerm ? "Search results" : activeFilter === "All" ? "Recently added" : activeFilter;
}
function renderQuickAccess() {
  const grid = $("#quick-grid");
  grid.replaceChildren();
  sortAlbums(albums).slice(0, 8).forEach((album, index) => grid.append(makeAlbumCard(album, index, true)));
  if (!albums.length) grid.innerHTML = '<p class="muted">Published releases will appear here.</p>';
}
function renderSidebar() {
  $("#sidebar-count").textContent = String(albums.length).padStart(2, "0");
  const list = $("#sidebar-albums");
  list.replaceChildren();
  sortAlbums(albums).slice(0, 12).forEach(album => {
    const item = document.createElement("button");
    item.type = "button";
    item.className = "sidebar-album";
    const art = document.createElement("span");
    art.className = "sidebar-album-art";
    art.textContent = "M";
    if (album.artwork_path) signedUrl(album.artwork_path).then(url => artwork(art, url, album.title)).catch(() => {});
    const copy = document.createElement("span");
    copy.className = "sidebar-album-copy";
    const title = document.createElement("strong");
    title.textContent = album.title;
    const type = document.createElement("small");
    type.textContent = album.release_type || "Release";
    copy.append(title, type);
    item.append(art, copy);
    item.addEventListener("click", () => openAlbum(album));
    list.append(item);
  });
  if (!albums.length) list.innerHTML = '<p class="sidebar-empty">No published releases yet.</p>';
}
async function openAlbum(album) {
  activeAlbum = album;
  $("#modal-title").textContent = album.title;
  $("#modal-type").textContent = (album.release_type || "Release").toUpperCase();
  $("#modal-description").textContent = album.description || "A release from Misstpeek’s music library.";
  const date = albumDate(album);
  $("#modal-meta").textContent = `${date && !Number.isNaN(date.valueOf()) ? date.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" }) + " · " : ""}${album.tracks.length} tracks`;
  $("#modal-track-count").textContent = `${album.tracks.length} TRACKS`;
  await loadArtwork($("#modal-art"), album.artwork_path, album.title);
  const list = $("#modal-tracks");
  list.replaceChildren();
  album.tracks.forEach((track, index) => {
    const row = document.createElement("div");
    row.className = "modal-track";
    const num = document.createElement("span");
    num.className = "track-number";
    num.textContent = String(index + 1).padStart(2, "0");
    const copy = document.createElement("div");
    copy.className = "modal-track-copy";
    const title = document.createElement("strong");
    title.textContent = track.title;
    const duration = document.createElement("small");
    duration.textContent = timeLabel(track.duration_seconds);
    copy.append(title, duration);
    const play = document.createElement("button");
    play.type = "button";
    play.className = "track-play";
    play.textContent = activeTrack?.id === track.id && !audio.paused ? "Ⅱ" : "▶";
    play.setAttribute("aria-label", `Play ${track.title}`);
    play.addEventListener("click", () => playTrack(track, album, album.tracks, index));
    row.append(num, copy, play);
    list.append(row);
  });
  $("#modal-favourite").textContent = isFavourite(album.id) ? "★" : "☆";
  $("#album-modal").classList.remove("hidden");
  document.body.classList.add("modal-open");
}
function closeAlbum() {
  $("#album-modal").classList.add("hidden");
  document.body.classList.remove("modal-open");
}
function renderFavourites() {
  const grid = $("#favourites-grid");
  grid.replaceChildren();
  const saved = albums.filter(album => isFavourite(album.id));
  saved.forEach((album, index) => grid.append(makeAlbumCard(album, index)));
  $("#favourites-empty").classList.toggle("hidden", saved.length > 0);
}
function showPage(page) {
  currentPage = page;
  $("#home-view").classList.toggle("hidden", page !== "home");
  $("#browse-view").classList.toggle("hidden", page !== "browse" && page !== "all");
  $("#favourites-view").classList.toggle("hidden", page !== "favourites");
  document.querySelectorAll(".side-nav-item").forEach(item => item.classList.toggle("is-active", item.dataset.page === page || (page === "all" && item.dataset.page === "all")));
  if (page === "browse" || page === "all") {
    $("#browse-grid").replaceChildren(...filteredAlbums().map((album, index) => makeAlbumCard(album, index)));
  }
  if (page === "favourites") renderFavourites();
  if (page === "browse") $("#library-search").focus();
}
async function loadLibrary() {
  if (!isConfigured) {
    $("#album-grid").innerHTML = '<p class="loading-state">Connect Supabase in assets/js/supabase.js to load the catalogue.</p>';
    return;
  }
  const { data, error } = await supabase.from("albums")
    .select("id,title,description,release_type,release_date,artwork_path,tracks(id,title,audio_path,track_number,duration_seconds)")
    .eq("status", "published")
    .order("release_date", { ascending: false });
  if (error) {
    console.error(error);
    $("#album-grid").textContent = "The music library could not be loaded. Please try again later.";
    return;
  }
  albums = (data || []).map(album => ({ ...album, tracks: (album.tracks || []).sort((a, b) => a.track_number - b.track_number) }));
  $("#album-count").textContent = String(albums.length).padStart(2, "0");
  renderSidebar();
  renderQuickAccess();
  renderMainGrid();
  renderFavourites();
  if (albums.length) {
    const featured = sortAlbums(albums)[0];
    $("#featured-title").textContent = featured.title;
    $("#featured-meta").textContent = metaLine(featured);
    $("#featured-description").textContent = featured.description || "Listen to the latest release from Misstpeek.";
    await loadArtwork($("#featured-art"), featured.artwork_path, featured.title);
    $("#featured-play").onclick = () => playAlbum(featured);
  }
}
function playRelative(direction) {
  if (!queue.length || queueIndex < 0) return;
  if (shuffle && direction > 0 && queue.length > 1) {
    let next = queueIndex;
    while (next === queueIndex) next = Math.floor(Math.random() * queue.length);
    queueIndex = next;
  } else {
    queueIndex += direction;
    if (queueIndex >= queue.length) queueIndex = repeat ? 0 : queue.length - 1;
    if (queueIndex < 0) queueIndex = repeat ? queue.length - 1 : 0;
  }
  playTrack(queue[queueIndex], activeAlbum, queue, queueIndex);
}

document.querySelectorAll(".side-nav-item").forEach(button => button.addEventListener("click", () => showPage(button.dataset.page)));
document.querySelectorAll("[data-page-link]").forEach(button => button.addEventListener("click", () => showPage(button.dataset.pageLink)));
$("#filters").addEventListener("click", event => {
  const button = event.target.closest("[data-filter]");
  if (!button) return;
  activeFilter = button.dataset.filter;
  $("#filters").querySelectorAll(".filter-chip").forEach(chip => chip.classList.toggle("is-selected", chip === button));
  renderMainGrid();
});
document.querySelectorAll("[data-filter-shortcut]").forEach(button => button.addEventListener("click", () => {
  activeFilter = button.dataset.filterShortcut;
  showPage("all");
  renderMainGrid();
}));
$("#library-search").addEventListener("input", event => {
  searchTerm = event.target.value.trim();
  $("#clear-search").classList.toggle("is-visible", !!searchTerm);
  renderMainGrid();
  if (currentPage === "browse" || currentPage === "all") showPage(currentPage);
});
$("#clear-search").addEventListener("click", () => { $("#library-search").value = ""; searchTerm = ""; $("#clear-search").classList.remove("is-visible"); renderMainGrid(); });
$("#sort-select").addEventListener("change", event => {
  sortMode = event.target.value;
  renderMainGrid();
  renderQuickAccess();
  if (currentPage === "browse" || currentPage === "all") showPage(currentPage);
});
document.querySelectorAll(".view-button").forEach(button => button.addEventListener("click", () => {
  $("#album-grid").classList.toggle("list-view", button.dataset.view === "list");
  document.querySelectorAll(".view-button").forEach(item => item.classList.toggle("is-selected", item === button));
}));
$("#close-modal").addEventListener("click", closeAlbum);
$("#modal-backdrop").addEventListener("click", closeAlbum);
$("#modal-play").addEventListener("click", () => playAlbum(activeAlbum));
$("#modal-shuffle").addEventListener("click", () => playAlbum(activeAlbum, true));
$("#modal-favourite").addEventListener("click", () => toggleFavourite(activeAlbum));
$("#player-favourite").addEventListener("click", () => toggleFavourite(activeAlbum));
$("#rail-favourite").addEventListener("click", () => toggleFavourite(activeAlbum));
$("#rail-play").addEventListener("click", () => playButton.click());
$("#featured-open").addEventListener("click", () => { if (albums.length) openAlbum(sortAlbums(albums)[0]); });
$("#featured-play").addEventListener("click", () => { if (albums.length) playAlbum(sortAlbums(albums)[0]); });
$("#rail-queue-toggle").addEventListener("click", () => $("#queue-list").scrollIntoView({ behavior: "smooth", block: "nearest" }));
$("#player-queue").addEventListener("click", () => $("#queue-list").scrollIntoView({ behavior: "smooth", block: "nearest" }));
playButton.addEventListener("click", async () => {
  if (!audio.src) return;
  if (audio.paused) { try { await audio.play(); } catch (error) { console.error(error); } }
  else audio.pause();
});
$("#previous-track").addEventListener("click", () => {
  if (audio.currentTime > 3) audio.currentTime = 0;
  else playRelative(-1);
});
$("#next-track").addEventListener("click", () => playRelative(1));
$("#shuffle-toggle").addEventListener("click", () => { shuffle = !shuffle; $("#shuffle-toggle").classList.toggle("is-on", shuffle); });
$("#repeat-toggle").addEventListener("click", () => { repeat = !repeat; $("#repeat-toggle").classList.toggle("is-on", repeat); });
$("#volume").addEventListener("input", event => { audio.volume = Number(event.target.value); });
seek.addEventListener("input", () => { if (audio.duration) audio.currentTime = Number(seek.value) / 100 * audio.duration; });
audio.addEventListener("timeupdate", () => {
  seek.value = audio.duration ? audio.currentTime / audio.duration * 100 : 0;
  $("#current-time").textContent = timeLabel(audio.currentTime);
  $("#total-time").textContent = timeLabel(audio.duration);
});
audio.addEventListener("play", () => setPlayingState(true));
audio.addEventListener("pause", () => setPlayingState(false));
audio.addEventListener("ended", () => {
  if (queueIndex < queue.length - 1 || repeat || shuffle) playRelative(1);
  else setPlayingState(false);
});
document.addEventListener("keydown", event => {
  const typing = ["INPUT", "TEXTAREA", "SELECT"].includes(document.activeElement.tagName);
  if (event.key === "/" && !typing) { event.preventDefault(); $("#library-search").focus(); }
  if (event.key === "Escape") closeAlbum();
  if (event.code === "Space" && !typing && !$("#album-modal").classList.contains("hidden")) return;
  if (event.code === "Space" && !typing) { event.preventDefault(); playButton.click(); }
  if (event.altKey && event.key === "ArrowRight") playRelative(1);
  if (event.altKey && event.key === "ArrowLeft") playRelative(-1);
});
$("#year").textContent = new Date().getFullYear();
audio.volume = 0.85;
renderQueue();
loadLibrary();
