import { supabase, isConfigured, MEDIA_BUCKET } from "./supabase.js";

const $ = selector => document.querySelector(selector);
const loginPanel = $("#login-panel");
const dashboard = $("#dashboard");
const loginMessage = $("#login-message");
const uploadMessage = $("#upload-message");
const albumList = $("#admin-albums");

function showDashboard(show) {
  loginPanel.classList.toggle("hidden", show);
  dashboard.classList.toggle("hidden", !show);
}

async function checkAdmin() {
  if (!isConfigured) {
    loginMessage.textContent = "Add your Supabase URL and publishable key in assets/js/supabase.js first.";
    return;
  }
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return;
  const { data, error } = await supabase.rpc("is_vault_admin");
  if (error || !data) {
    await supabase.auth.signOut();
    loginMessage.textContent = "This account is not authorised to administer the Vault.";
    return;
  }
  showDashboard(true);
  await loadAlbums();
}

document.querySelector("#login-form").addEventListener("submit", async event => {
  event.preventDefault();
  if (!isConfigured) return;
  loginMessage.textContent = "Signing in…";
  const { error } = await supabase.auth.signInWithPassword({ email: $("#email").value.trim(), password: $("#password").value });
  if (error) { loginMessage.textContent = error.message; return; }
  await checkAdmin();
});

document.querySelector("#sign-out").addEventListener("click", async () => {
  await supabase.auth.signOut();
  showDashboard(false);
  $("#password").value = "";
});

async function signedArtwork(path) {
  if (!path) return null;
  const { data, error } = await supabase.storage.from(MEDIA_BUCKET).createSignedUrl(path, 3600);
  if (error) throw error;
  return data.signedUrl;
}

function makeTrackRow(track, album) {
  const row = document.createElement("div");
  row.className = "admin-track-row";
  const number = document.createElement("span");
  number.className = "admin-track-number";
  number.textContent = String(track.track_number).padStart(2, "0");
  const title = document.createElement("span");
  title.className = "admin-track-title";
  title.textContent = track.title;
  const edit = document.createElement("button");
  edit.type = "button";
  edit.className = "admin-track-edit";
  edit.textContent = "Edit";
  edit.addEventListener("click", () => {
    const editor = document.createElement("div");
    editor.className = "track-editor";
    const input = document.createElement("input");
    input.type = "text";
    input.maxLength = 200;
    input.value = track.title;
    input.setAttribute("aria-label", `Track ${track.track_number} title`);
    const save = document.createElement("button");
    save.type = "button";
    save.className = "save";
    save.textContent = "Save";
    const cancel = document.createElement("button");
    cancel.type = "button";
    cancel.textContent = "Cancel";
    const close = () => renderTrackRows(album, row.parentElement);
    cancel.addEventListener("click", close);
    save.addEventListener("click", async () => {
      const newTitle = input.value.trim();
      if (!newTitle) { input.focus(); return; }
      save.disabled = true;
      save.textContent = "Saving…";
      const { error } = await supabase.from("tracks").update({ title: newTitle }).eq("id", track.id);
      if (error) {
        save.disabled = false;
        save.textContent = "Save";
        alert(`Could not update track: ${error.message}`);
        return;
      }
      track.title = newTitle;
      close();
    });
    input.addEventListener("keydown", event => { if (event.key === "Enter") save.click(); if (event.key === "Escape") cancel.click(); });
    editor.append(input, save, cancel);
    row.replaceChildren(number, title, edit, editor);
    input.focus();
    input.select();
  });
  row.append(number, title, edit);
  return row;
}

function renderTrackRows(album, container) {
  container.replaceChildren();
  (album.tracks || []).sort((a, b) => a.track_number - b.track_number).forEach(track => container.append(makeTrackRow(track, album)));
}

async function renderAlbum(album) {
  const card = document.createElement("article");
  card.className = "admin-release";
  const top = document.createElement("div");
  top.className = "admin-release-top";
  const art = document.createElement("div");
  art.className = "admin-release-art";
  const fallback = document.createElement("span");
  fallback.className = "art-fallback";
  fallback.textContent = "M";
  art.append(fallback);
  if (album.artwork_path) {
    try {
      const url = await signedArtwork(album.artwork_path);
      const img = document.createElement("img");
      img.src = url;
      img.alt = `${album.title} artwork`;
      art.replaceChildren(img);
    } catch (error) { console.error(error); }
  }
  const info = document.createElement("div");
  info.className = "admin-release-info";
  const title = document.createElement("h3");
  title.textContent = album.title;
  const meta = document.createElement("p");
  meta.textContent = `${album.release_type || "Release"} · ${album.tracks.length} tracks`;
  info.append(title, meta);
  const status = document.createElement("span");
  status.className = `status-pill ${album.status}`;
  status.textContent = album.status;
  top.append(art, info, status);
  const actions = document.createElement("div");
  actions.className = "release-actions";
  const publish = document.createElement("button");
  publish.type = "button";
  publish.className = "small-action primary";
  publish.textContent = album.status === "published" ? "Unpublish" : "Publish release";
  publish.addEventListener("click", async () => {
    publish.disabled = true;
    const nextStatus = album.status === "published" ? "draft" : "published";
    const { error } = await supabase.from("albums").update({ status: nextStatus }).eq("id", album.id);
    if (error) { alert(`Could not update release: ${error.message}`); publish.disabled = false; return; }
    album.status = nextStatus;
    await loadAlbums();
  });
  const refresh = document.createElement("button");
  refresh.type = "button";
  refresh.className = "small-action";
  refresh.textContent = "Refresh";
  refresh.addEventListener("click", loadAlbums);
  actions.append(publish, refresh);
  const trackList = document.createElement("div");
  trackList.className = "admin-track-list";
  renderTrackRows(album, trackList);
  card.append(top, actions, trackList);
  return card;
}

async function loadAlbums() {
  albumList.innerHTML = '<div class="loading-state">Loading your releases…</div>';
  const { data, error } = await supabase.from("albums")
    .select("id,title,status,release_date,release_type,artwork_path,tracks(id,title,track_number)")
    .order("created_at", { ascending: false });
  if (error) { albumList.textContent = error.message; return; }
  const albums = (data || []).map(album => ({ ...album, tracks: (album.tracks || []).sort((a, b) => a.track_number - b.track_number) }));
  $("#admin-release-count").textContent = `${albums.length} RELEASES`;
  albumList.replaceChildren();
  for (const album of albums) albumList.append(await renderAlbum(album));
  if (!albums.length) albumList.innerHTML = '<p class="admin-empty">No releases yet. Create your first release using the form.</p>';
}

document.querySelector("#album-form").addEventListener("submit", async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const submit = form.querySelector('button[type="submit"]');
  const title = $("#album-title").value.trim();
  const files = [...$("#audio-files").files];
  const artwork = $("#artwork").files[0];
  if (!files.length) { uploadMessage.textContent = "Choose at least one audio file."; return; }
  if (!title) { uploadMessage.textContent = "Enter a release title."; return; }
  submit.disabled = true;
  uploadMessage.textContent = "Creating draft release…";
  const { data: album, error: albumError } = await supabase.from("albums").insert({
    title,
    description: $("#album-description").value.trim(),
    release_date: $("#release-date").value || null,
    release_type: $("#release-type").value,
    status: "draft"
  }).select().single();
  if (albumError) {
    uploadMessage.textContent = albumError.message;
    submit.disabled = false;
    return;
  }
  try {
    if (artwork) {
      const ext = artwork.name.split(".").pop().toLowerCase();
      const path = `albums/${album.id}/artwork-${crypto.randomUUID()}.${ext}`;
      const { error } = await supabase.storage.from(MEDIA_BUCKET).upload(path, artwork, { upsert: false, contentType: artwork.type || undefined });
      if (error) throw error;
      const { error: updateError } = await supabase.from("albums").update({ artwork_path: path }).eq("id", album.id);
      if (updateError) throw updateError;
    }
    for (let index = 0; index < files.length; index++) {
      const file = files[index];
      const ext = file.name.split(".").pop().toLowerCase();
      const path = `albums/${album.id}/tracks/${String(index + 1).padStart(2, "0")}-${crypto.randomUUID()}.${ext}`;
      uploadMessage.textContent = `Uploading track ${index + 1} of ${files.length}: ${file.name}`;
      const { error: storageError } = await supabase.storage.from(MEDIA_BUCKET).upload(path, file, { upsert: false, contentType: file.type || undefined });
      if (storageError) throw storageError;
      const trackTitle = file.name.replace(/\.[^.]+$/, "").replace(/^\d+[\s._-]*/, "");
      const { error: trackError } = await supabase.from("tracks").insert({ album_id: album.id, title: trackTitle || file.name, audio_path: path, track_number: index + 1, mime_type: file.type || null });
      if (trackError) throw trackError;
    }
    uploadMessage.textContent = `“${title}” was uploaded as a draft. Review the track names, then publish it when ready.`;
    form.reset();
    await loadAlbums();
  } catch (error) {
    console.error(error);
    uploadMessage.textContent = `Upload stopped: ${error.message}. The release remains a draft; check its uploaded files before retrying.`;
    await loadAlbums();
  } finally {
    submit.disabled = false;
  }
});

checkAdmin();
