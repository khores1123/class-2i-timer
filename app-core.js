// === 0. SUPABASE CONFIG & GLOBALS ===
var SUPABASE_URL = "https://" + "qptxchnvetksbsakggmx.supabase.co";
var SUPABASE_KEY = "sb_publishable_TWERboDcOYKUcNWffMMKIg_-kqcUp_A";
var CLASS_NAME = "2I";

var sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_KEY);
var syncChannel = null;
var syncedLogs = [];

var ALERT_SEC = 300;
var boys = Array.from({ length: 30 }, function(_, i) { return i === 0 ? "黄小明" : "男同学" + (i + 1); });
var girls = Array.from({ length: 30 }, function(_, i) { return i === 0 ? "许小美" : "女同学" + (i + 1); });

var tasks = [
  { id: "toilet", label: "🚽 上厕所", activeText: "正在上厕所" },
  { id: "books",  label: "📚 帮老师拿书本", activeText: "正在拿书本" },
  { id: "office", label: "🏫 去办公室 / 找老师", activeText: "正在去办公室" },
  { id: "clinic", label: "🏥 去医务室 / 喝水", activeText: "正在去医务室" },
  { id: "other",  label: "🏃 其他事务", activeText: "正在处理事务" }
];

var icons = {
  left:   '<circle cx="50" cy="17" r="9.5"/><path d="M35 31C31.5 31 29 33.5 29 37V58C29 60.5 31 62 33 62S37 60.5 37 58V40H39V87C39 90 41.2 92 44 92S49 90 49 87V61H51V87C51 90 53.2 92 56 92S61 90 61 87V40H63V58C63 60.5 65 62 67 62S71 60.5 71 58V37C71 33.5 68.5 31 65 31Z"/>',
  right:  '<circle cx="50" cy="17" r="9.5"/><path d="M40 31C36.5 31 34 33.5 33 37L26 57C25.2 59.3 26.8 61.5 29 61.5 31 61.5 32.5 60.2 33.2 58.2L39 41H41L32 68H41V87C41 90 43 92 45.5 92S50 90 50 87V68H51V87C51 90 53 92 55.5 92S60 90 60 87V68H69L60 41H62L67.8 58.2C68.5 60.2 70 61.5 72 61.5 74.2 61.5 75.8 59.3 75 57L68 37C67.3 33.5 64.5 31 61 31Z"/>',
  books:  '<path d="M22 25C22 21 25 18 29 18H74V72H29C26.5 72 24.5 73.5 24.5 76S26.5 80 29 80H74V86H29C23 86 18 81 18 75V25H22ZM32 28V62H66V28H32ZM38 36H60V42H38V36ZM38 48H54V54H38V48Z"/>',
  office: '<path d="M50 14L14 36H22V84H42V60H58V84H78V36H86L50 14ZM36 44H46V54H36V44ZM54 44H64V54H54V44Z"/>',
  clinic: '<path d="M40 16H60V40H84V60H60V84H40V60H16V40H40V16Z"/>',
  other:  '<circle cx="62" cy="18" r="8.5"/><path d="M45 32L32 45L38 51L47 42L53 48L36 68L22 68V76H41L56 59L64 67L56 86L64 90L75 64L62 51L69 43L79 52L85 46L68 30C63 26 51 26 45 32Z"/>'
};

var $ = function(id) { return document.getElementById(id); };
var pad = function(n) { return String(n).padStart(2, "0"); };
var state = { left: { on: false }, right: { on: false } };
var audioCtx = null;

// === 1. BUILD PANELS ===
["left", "right"].forEach(function(side) {
  var isL = side === "left";
  document.body.insertAdjacentHTML("beforeend",
    '<div id="' + side + '-panel" class="panel">' +
      '<div class="timer-frame"><div class="timer-label">分钟：秒数</div><div id="' + side + '-time" class="timer-value">00:00</div></div>' +
      '<div class="center-stage"><svg id="' + side + '-svg" viewBox="0 0 100 100">' + icons[side] + '</svg>' +
      '<div id="' + side + '-badge" class="status-display">' + (isL ? "🚹" : "🚺") + ' ：目前无人外出</div></div>' +
      '<div class="controls"><div class="select-group">' +
        '<select id="' + side + '-select"></select>' +
        '<select id="' + side + '-task">' +
        tasks.map(function(t) { return '<option value="' + t.id + '">' + t.label + '</option>'; }).join("") + '</select>' +
      '</div><button id="' + side + '-btn" class="action-btn" type="button" onclick="toggle(\'' + side + '\')">✅ 确认</button></div>' +
    '</div>'
  );
});

// === 2. ROSTER DROPDOWNS & EDITOR ===
function renderStudentDropdowns() {
  ["left", "right"].forEach(function(side) {
    var sel = $(side + "-select");
    if (!sel) return;
    var currentVal = state[side].on ? state[side].name : sel.value;
    var isL = side === "left";
    var list = isL ? boys : girls;
    sel.innerHTML = '<option value="">-- 选择' + (isL ? "男" : "女") + '同学 --</option>' +
      list.map(function(n, i) { return '<option value="' + n + '">' + (i + 1) + '. ' + n + '</option>'; }).join("");
    if (currentVal && list.indexOf(currentVal) !== -1) {
      sel.value = currentVal;
    } else if (currentVal && state[side].on) {
      sel.insertAdjacentHTML("beforeend", '<option value="' + currentVal + '">' + currentVal + '</option>');
      sel.value = currentVal;
    }
  });
}
renderStudentDropdowns();

function applyRosterData(row) {
  if (!row) return;
  if (Array.isArray(row.boys) && row.boys.length) boys = row.boys.slice(0, 30);
  if (Array.isArray(row.girls) && row.girls.length) girls = row.girls.slice(0, 30);
  renderStudentDropdowns();
}

async function loadRosterFromSupabase() {
  try {
    var res = await sb.from("class_rosters").select("boys, girls").eq("class_name", CLASS_NAME).maybeSingle();
    if (res.data) applyRosterData(res.data);
  } catch (e) {}
}

function openRosterModal() {
  $("boys-textarea").value = boys.join("\n");
  $("girls-textarea").value = girls.join("\n");
  $("roster-status").textContent = "";
  $("roster-modal").classList.add("open");
}

function closeRosterModal() {
  $("roster-modal").classList.remove("open");
}

async function saveRosterToSupabase() {
  var newBoys = $("boys-textarea").value.split(/\r?\n/).map(function(s) { return s.trim(); }).filter(Boolean).slice(0, 30);
  var newGirls = $("girls-textarea").value.split(/\r?\n/).map(function(s) { return s.trim(); }).filter(Boolean).slice(0, 30);
  if (!newBoys.length || !newGirls.length) return alert("男同学和女同学名单都至少需要保留1个名字！");

  var btn = $("save-roster-btn");
  var status = $("roster-status");
  btn.disabled = true;
  status.style.color = "#2563eb";
  status.textContent = "正在保存到云端...";

  var res = await sb.from("class_rosters").upsert({
    class_name: CLASS_NAME,
    boys: newBoys,
    girls: newGirls,
    updated_at: new Date().toISOString()
  });

  btn.disabled = false;
  if (res.error) {
    status.style.color = "#dc2626";
    status.textContent = "保存失败：" + res.error.message;
  } else {
    boys = newBoys;
    girls = newGirls;
    renderStudentDropdowns();
    status.style.color = "#16a34a";
    status.textContent = "✅ 名单已成功更新并同步至所有电脑！";
  }
}
