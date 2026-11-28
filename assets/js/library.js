import { supabase, isConfigured, MEDIA_BUCKET } from "./supabase.js";

const grid = document.querySelector("#album-grid");
const count = document.querySelector("#album-count");
const audio = document.querySelector("#audio");
const player = document.querySelector("#player");
const playButton = document.querySelector("#play-pause");
const seek = document.querySelector("#seek");
const currentTime = document.querySelector("#current-time");
const totalTime = document.querySelector("#total-time");
let activeTrack = null;

const timeLabel = value => {
  if (!Number.isFinite(value)) return "0:00";
  const minutes = Math.floor(value / 60);
  return `${minutes}:${String(Math.floor(value % 60)).padStart(2, "0")}`;
};

async function signedMediaUrl(path) {
  const { data, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

async function playTrack(track, album) {
  try {
    const url = await signedMediaUrl(track.audio_path);
    activeTrack = track;
    audio.src = url;
    document.querySelector("#player-title").textContent = track.title;
    document.querySelector("#player-album").textContent = album.title;
    player.classList.remove("hidden");
    await audio.play();
    playButton.textContent = "Ⅱ";
  } catch (error) {
    console.error(error);
    alert("This track could not be played. Check its publication status and Storage policy.");
  }
}

function renderAlbum(album) {
  const card = document.createElement("article");
  card.className = "album-card";
  const cover = document.createElement("div");
  cover.className = "cover";
  cover.textContent = "M.";
  if (album.artwork_path) {
    signedMediaUrl(album.artwork_path).then(url => {
      const img = document.createElement("img");
      img.className = "cover";
      img.alt = `${album.title} artwork`;
      img.src = url;
      cover.replaceWith(img);
    }).catch(console.error);
  }
  const title = document.createElement("h3");
  title.textContent = album.title;
  const meta = document.createElement("p");
  meta.textContent = `${album.release_type || "Release"} · ${album.release_date || "Date not set"}`;
  card.append(cover, title, meta);

  const tracks = document.createElement("div");
  tracks.className = "track-list";
  (album.tracks || []).forEach(track => {
    const row = document.createElement("div");
    row.className = "track-row";
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = "▶";
    button.setAttribute("aria-label", `Play ${track.title}`);
    button.addEventListener("click", () => playTrack(track, album));
    const name = document.createElement("span");
    name.textContent = track.title;
    const duration = document.createElement("span");
    duration.textContent = timeLabel(track.duration_seconds);
    row.append(button, name, duration);
    tracks.append(row);
  });
  card.append(tracks);
  grid.append(card);
}

async function loadLibrary() {
  if (!isConfigured) {
    grid.innerHTML = '<p class="muted">Connect your Supabase project to load the catalogue. See README.md.</p>';
    return;
  }
  const { data, error } = await supabase
    .from("albums")
    .select("id,title,release_type,release_date,artwork_path,tracks(id,title,audio_path,track_number,duration_seconds)")
    .eq("status", "published")
    .order("release_date", { ascending: false });
  if (error) {
    console.error(error);
    grid.textContent = "The catalogue could not be loaded.";
    return;
  }
  count.textContent = `${data.length} releases`;
  grid.replaceChildren();
  data.forEach(album => {
    album.tracks.sort((a, b) => a.track_number - b.track_number);
    renderAlbum(album);
  });
  if (!data.length) grid.innerHTML = '<p class="muted">No releases have been published yet.</p>';
}

playButton.addEventListener("click", async () => {
  if (!audio.src) return;
  if (audio.paused) { await audio.play(); playButton.textContent = "Ⅱ"; }
  else { audio.pause(); playButton.textContent = "▶"; }
});
audio.addEventListener("timeupdate", () => {
  seek.value = audio.duration ? (audio.currentTime / audio.duration) * 100 : 0;
  currentTime.textContent = timeLabel(audio.currentTime);
  totalTime.textContent = timeLabel(audio.duration);
});
seek.addEventListener("input", () => {
  if (audio.duration) audio.currentTime = (Number(seek.value) / 100) * audio.duration;
});
audio.addEventListener("ended", () => { playButton.textContent = "▶"; });

document.querySelector("#year").textContent = new Date().getFullYear();
loadLibrary();
