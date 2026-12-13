// === 4. AUTHENTICATION ===
function showApp(user) {
  document.getElementById("auth-gate").style.display = "none";
  document.getElementById("user-bar").style.display = "flex";
  document.getElementById("user-email").textContent = user.email || "已登录";
  loadRosterFromSupabase();
  initLiveSync();
}

function showLogin(msg) {
  document.getElementById("auth-gate").style.display = "flex";
  document.getElementById("user-bar").style.display = "none";
  document.getElementById("auth-sub").textContent = "请先登录后使用班级外出记录系统";
  document.getElementById("google-login-btn").style.display = "flex";
  if (msg) document.getElementById("auth-msg").textContent = msg;
}

async function signInWithGoogle() {
  document.getElementById("auth-msg").textContent = "正在跳转到 Google 登录...";
  var res = await sb.auth.signInWithOAuth({
    provider: "google",
    options: { redirectTo: window.location.origin, queryParams: { prompt: "select_account" } }
  });
  if (res.error) showLogin("登录失败：" + res.error.message);
}

async function signOut() {
  if (syncChannel) { sb.removeChannel(syncChannel); syncChannel = null; }
  await sb.auth.signOut();
  showLogin("");
}

sb.auth.onAuthStateChange(function(event, session) {
  if (session && session.user) showApp(session.user);
  else showLogin("");
});

// === 5. SYNCHRONIZED DAILY LOGS ===
function todayStr() { var d = new Date(); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); }
function getTodayLogs() {
  var today = todayStr();
  return (Array.isArray(syncedLogs) ? syncedLogs : []).filter(function(r) { return r.date === today; });
}

function renderLogTable() {
  var logs = getTodayLogs();
  $("log-title").textContent = "📋 今日外出记录（共 " + logs.length + " 次）";
  $("log-tbody").innerHTML = logs.length
    ? logs.map(function(r, i) {
        var over = r.sec >= ALERT_SEC;
        return '<tr><td>' + (i + 1) + '</td><td><strong>' + r.name + '</strong></td><td>' + r.task + '</td><td>' + r.out + '</td><td>' + r.in + '</td><td class="' + (over ? 'overtime-tag' : '') + '">' + r.dur + (over ? ' ⚠️' : '') + '</td></tr>';
      }).join("")
    : '<tr><td colspan="6" style="padding:24px; color:#64748b;">今天暂无外出记录</td></tr>';
}

function openLogModal() { renderLogTable(); $("log-modal").classList.add("open"); }
function closeLogModal() { $("log-modal").classList.remove("open"); }

async function clearLogs() {
  if (!confirm("确定要清空所有电脑上今天的外出记录吗？")) return;
  await sb.from("class_live_state").update({ daily_logs: [], updated_at: new Date().toISOString() }).eq("class_name", CLASS_NAME);
}

function exportCSV() {
  var logs = getTodayLogs();
  if (!logs.length) return alert("今天暂无记录可导出！");
  var csv = "\uFEFF序号,姓名,外出事项,外出时间,回来时间,用时\n" + logs.map(function(r, i) { return [i + 1, r.name, r.task, r.out, r.in, r.dur].join(","); }).join("\n");
  var a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }));
  a.download = "2I_log_" + todayStr() + ".csv";
  a.click();
}

// === 6. REAL-TIME MULTI-PC TIMER & BUTTON SYNC ===
function fmtClock(d) { return pad(d.getHours()) + ":" + pad(d.getMinutes()) + ":" + pad(d.getSeconds()); }
function fmtDur(s)   { return pad(Math.floor(s / 60)) + ":" + pad(s % 60); }
function beep() {
  try {
    audioCtx = audioCtx || new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === "suspended") audioCtx.resume();
    var o = audioCtx.createOscillator(), g = audioCtx.createGain();
    o.frequency.value = 880; g.gain.value = 0.25;
    o.connect(g); g.connect(audioCtx.destination); o.start();
    setTimeout(function() { o.stop(); }, 250);
  } catch (e) {}
}

function tick(side) {
  var s = state[side];
  if (!s.on) return;
  s.sec = Math.max(0, Math.floor((Date.now() - s.start) / 1000));
  $(side + "-time").textContent = fmtDur(s.sec);
  var min = Math.floor(s.sec / 60);
  if (s.sec >= ALERT_SEC && min > s.lastBeep) {
    s.lastBeep = min;
    beep();
    $(side + "-panel").classList.add("alert");
  }
}
document.addEventListener("visibilitychange", function() { if (!document.hidden) { tick("left"); tick("right"); } });

function applySideState(side, studentName, startTimeMs, taskId) {
  var s = state[side], panel = $(side + "-panel"), sel = $(side + "-select"), taskSel = $(side + "-task"), btn = $(side + "-btn");
  var isRunning = Boolean(studentName && startTimeMs);

  if (isRunning) {
    var t = tasks.find(function(x) { return x.id === taskId; }) || tasks[0];
    if (!s.on || s.start !== Number(startTimeMs) || s.name !== studentName) {
      clearInterval(s.timer);
      var elapsed = Math.max(0, Math.floor((Date.now() - Number(startTimeMs)) / 1000));
      Object.assign(s, {
        on: true, sec: elapsed, start: Number(startTimeMs), lastBeep: Math.floor(elapsed / 60),
        name: studentName, taskId: t.id, task: t.label.replace(/^[^\u4e00-\u9fa5]+/, "").trim(),
        out: fmtClock(new Date(Number(startTimeMs)))
      });
      s.timer = setInterval(function() { tick(side); }, 250);
    }
    if (Array.from(sel.options).every(function(o) { return o.value !== studentName; })) {
      sel.insertAdjacentHTML("beforeend", '<option value="' + studentName + '">' + studentName + '</option>');
    }
    sel.value = studentName; taskSel.value = t.id;
    sel.disabled = taskSel.disabled = true;
    panel.classList.add("active");
    if (s.sec >= ALERT_SEC) panel.classList.add("alert");
    $(side + "-svg").innerHTML = icons[t.id] || icons[side];
    $(side + "-badge").textContent = studentName + "：" + t.activeText;
    btn.textContent = "🔙 回来";
    tick(side);
    controlLight(side, true);
  } else {
    clearInterval(s.timer);
    s.on = false; s.sec = 0; s.name = "";
    sel.disabled = taskSel.disabled = false;
    sel.value = ""; taskSel.value = "toilet";
    panel.classList.remove("active", "alert");
    $(side + "-svg").innerHTML = icons[side];
    $(side + "-badge").textContent = (side === "left" ? "🚹" : "🚺") + " ：目前无人外出";
    $(side + "-time").textContent = "00:00";
    btn.textContent = "✅ 确认";
    controlLight(side, false);
  }
}

function applyLiveRow(row) {
  if (!row) return;
  syncedLogs = Array.isArray(row.daily_logs) ? row.daily_logs : [];
  if ($("log-modal").classList.contains("open")) renderLogTable();
  applySideState("left", row.boy_student, row.boy_start_time, row.boy_task);
  applySideState("right", row.girl_student, row.girl_start_time, row.girl_task);
}

async function initLiveSync() {
  var badge = $("sync-badge");
  badge.textContent = "🟡 连接中...";
  var res = await sb.from("class_live_state").select("*").eq("class_name", CLASS_NAME).maybeSingle();
  if (res.data) applyLiveRow(res.data);

  if (syncChannel) sb.removeChannel(syncChannel);
  syncChannel = sb.channel("sync-class-" + CLASS_NAME)
    .on("postgres_changes", { event: "*", schema: "public", table: "class_live_state", filter: "class_name=eq." + CLASS_NAME }, function(payload) {
      if (payload.new) applyLiveRow(payload.new);
    })
    .on("postgres_changes", { event: "*", schema: "public", table: "class_rosters", filter: "class_name=eq." + CLASS_NAME }, function(payload) {
      if (payload.new) applyRosterData(payload.new);
    })
    .subscribe(function(status) {
      if (status === "SUBSCRIBED") { badge.style.color = "#16a34a"; badge.textContent = "🟢 已多机同步"; }
      else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") { badge.style.color = "#dc2626"; badge.textContent = "🔴 同步重连中..."; }
    });
}

async function toggle(side) {
  var s = state[side], sel = $(side + "-select"), taskSel = $(side + "-task"), btn = $(side + "-btn");
  var isLeft = side === "left";

  if (!s.on) {
    if (!sel.value) return alert(isLeft ? "请先选择男同学姓名！" : "请先选择女同学姓名！");
    var studentName = sel.value, taskId = taskSel.value, nowMs = Date.now();
    btn.disabled = true;
    applySideState(side, studentName, nowMs, taskId);
    var patch = isLeft
      ? { boy_student: studentName, boy_start_time: nowMs, boy_task: taskId, updated_at: new Date().toISOString() }
      : { girl_student: studentName, girl_start_time: nowMs, girl_task: taskId, updated_at: new Date().toISOString() };
    var res = await sb.from("class_live_state").update(patch).eq("class_name", CLASS_NAME);
    btn.disabled = false;
    if (res.error) alert("同步失败，请检查网络：" + res.error.message);
  } else {
    btn.disabled = true;
    var latest = await sb.from("class_live_state").select("*").eq("class_name", CLASS_NAME).maybeSingle();
    var row = latest.data || {};
    var activeStudent = isLeft ? row.boy_student : row.girl_student;
    var activeStart = isLeft ? row.boy_start_time : row.girl_start_time;
    var activeTaskId = isLeft ? row.boy_task : row.girl_task;

    var today = todayStr();
    var currentLogs = (Array.isArray(row.daily_logs) ? row.daily_logs : []).filter(function(item) { return item.date === today; });

    if (activeStudent && activeStart) {
      var durSec = Math.max(0, Math.floor((Date.now() - Number(activeStart)) / 1000));
      var tObj = tasks.find(function(x) { return x.id === activeTaskId; }) || tasks[0];
      currentLogs.push({
        date: today, name: activeStudent, task: tObj.label.replace(/^[^\u4e00-\u9fa5]+/, "").trim(),
        out: fmtClock(new Date(Number(activeStart))), in: fmtClock(new Date()), dur: fmtDur(durSec), sec: durSec
      });
    }

    var clearPatch = isLeft
      ? { boy_student: null, boy_start_time: null, boy_task: null, daily_logs: currentLogs, updated_at: new Date().toISOString() }
      : { girl_student: null, girl_start_time: null, girl_task: null, daily_logs: currentLogs, updated_at: new Date().toISOString() };

    applySideState(side, null, null, null);
    var res = await sb.from("class_live_state").update(clearPatch).eq("class_name", CLASS_NAME);
    btn.disabled = false;
    if (res.error) alert("同步失败，请检查网络：" + res.error.message);
  }
}
