
const $ = id => document.getElementById(id);

const video = $("video");

let stream = null;
let watchId = null;
let gps = null;
let facing = "environment";

let serverOffset = null;
let serverChecked = 0;

let photoBlob = null;
let photoName = "";

// แจ้งเตือน
function toast(msg) {
  const el = $("toast");
  el.textContent = msg;
  el.style.display = "block";

  clearTimeout(window.toastTimer);

  window.toastTimer = setTimeout(() => {
    el.style.display = "none";
  }, 3000);
}

// จัดรูปแบบวันเวลา
function formatDate(date) {
  return new Intl.DateTimeFormat("th-TH", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
    timeZone: "Asia/Bangkok"
  }).format(date);
}

// พิกัด GPS
function formatGPS(p) {
  return `${p.latitude.toFixed(6)}, ${p.longitude.toFixed(6)}`;
}

// อ่านเวลาเซิร์ฟเวอร์จากเว็บไซต์เดียวกัน
async function syncTime() {

  if (!navigator.onLine) {
    throw Error("OFFLINE");
  }

  const start = Date.now();

  const url = new URL("./", location.href);
  url.searchParams.set("_clock", start);

  const res = await fetch(url, {
    method: "HEAD",
    cache: "no-store"
  });

  const end = Date.now();

  const header = res.headers.get("Date");

  if (!res.ok || !header) {
    throw Error("SERVER TIME ERROR");
  }

  const server = Date.parse(header);

  if (!Number.isFinite(server)) {
    throw Error("INVALID TIME");
  }

  serverOffset =
    server + ((end - start) / 2) - end;

  serverChecked = end;
}

// เลือกเวลา
function getTime() {

  const verified =
    serverOffset !== null &&
    navigator.onLine &&
    Date.now() - serverChecked < 120000;

  return {
    date: verified
      ? new Date(Date.now() + serverOffset)
      : new Date(),

    verified
  };
}

// อัปเดตหน้าจอ
function updateDisplay() {

  const time = getTime();

  $("dateText").textContent =
    formatDate(time.date) +
    (time.verified ? "" : " | เวลาเครื่อง - ไม่ยืนยัน");

  $("gpsText").textContent = gps
    ? "พิกัด GPS " + formatGPS(gps)
    : "กำลังค้นหาพิกัด GPS...";

  $("networkStatus").textContent =
    navigator.onLine ? "ออนไลน์" : "ออฟไลน์";

  $("timeStatus").textContent =
    time.verified ? "เซิร์ฟเวอร์ยืนยันได้" : "เวลาเครื่อง - ไม่ยืนยัน";
}

// เปิด GPS
function startGPS() {

  if (!navigator.geolocation) {
    toast("อุปกรณ์ไม่รองรับ GPS");
    return;
  }

  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
  }

  watchId = navigator.geolocation.watchPosition(

    position => {

      gps = {
        latitude: position.coords.latitude,
        longitude: position.coords.longitude,
        accuracy: position.coords.accuracy
      };

      $("gpsStatus").textContent =
        "พร้อมใช้งาน ±" + Math.round(gps.accuracy) + " เมตร";

      updateDisplay();

    },

    error => {

      $("gpsStatus").textContent =
        error.code === 1
          ? "กรุณาอนุญาตตำแหน่ง"
          : "กำลังรอสัญญาณ GPS";

    },

    {
      enableHighAccuracy: true,
      maximumAge: 0,
      timeout: 20000
    }

  );
}

// เปิดกล้อง
async function openCamera() {

  try {

    if (!navigator.mediaDevices?.getUserMedia) {
      throw Error("กรุณาเปิดผ่าน HTTPS");
    }

    if (stream) {
      stream.getTracks().forEach(t => t.stop());
    }

    stream = await navigator.mediaDevices.getUserMedia({

      video: {
        facingMode: { ideal: facing },
        width: { ideal: 1920 },
        height: { ideal: 1080 }
      },

      audio: false

    });

    video.srcObject = stream;

    await video.play();

    $("placeholder").classList.add("hidden");
    $("watermarkPreview").classList.remove("hidden");

    $("startBtn").textContent = "ปิดกล้อง";

    $("captureBtn").disabled = false;
    $("switchBtn").disabled = false;

    startGPS();

    if (navigator.onLine) {
      try {
        await syncTime();
      } catch (e) {
        serverOffset = null;
      }
    }

    updateDisplay();

  } catch (e) {

    toast(e.message || "เปิดกล้องไม่สำเร็จ");

  }

}

// ปิดกล้อง
function closeCamera() {

  if (stream) {
    stream.getTracks().forEach(t => t.stop());
  }

  stream = null;

  video.srcObject = null;

  $("placeholder").classList.remove("hidden");
  $("watermarkPreview").classList.add("hidden");

  $("startBtn").textContent = "เปิดกล้อง";

  $("captureBtn").disabled = true;
  $("switchBtn").disabled = true;

  if (watchId !== null) {
    navigator.geolocation.clearWatch(watchId);
  }

  watchId = null;
}

// ประทับข้อมูลบนภาพ
function drawWatermark(ctx, width, height, lines) {

  const scale = width / 1000;
  const font = Math.max(18, Math.round(25 * scale));
  const padding = Math.round(18 * scale);
  const lineHeight = Math.round(font * 1.5);

  const boxHeight =
    lines.length * lineHeight + padding;

  ctx.fillStyle = "rgba(0,0,0,0.75)";

  ctx.fillRect(
    0,
    height - boxHeight,
    width,
    boxHeight
  );

  ctx.fillStyle = "#ffffff";

  ctx.font = `600 ${font}px system-ui`;

  ctx.textBaseline = "top";

  lines.forEach((line, index) => {

    ctx.fillText(
      line,
      padding,
      height - boxHeight + padding / 2 + index * lineHeight
    );

  });

}

// ถ่ายภาพ
async function capturePhoto() {

  if (!stream || !video.videoWidth) {
    return toast("กรุณาเปิดกล้องก่อน");
  }

  if (!gps) {
    return toast("กำลังค้นหาพิกัด GPS");
  }

  if (gps.accuracy > 100) {
    return toast("GPS ยังไม่แม่นยำ กรุณารอสัญญาณ");
  }

  $("captureBtn").disabled = true;

  try {

    // ตรวจสอบเวลาใหม่ทันทีเมื่อกดถ่าย
    if (navigator.onLine) {

      try {
        await syncTime();
      } catch (e) {
        serverOffset = null;
      }

    }

    const time = getTime();

    const canvas = document.createElement("canvas");

    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;

    const ctx = canvas.getContext("2d");

    // ดึงภาพจากกล้องโดยตรง
    ctx.drawImage(
      video,
      0,
      0,
      canvas.width,
      canvas.height
    );

    // ข้อมูลที่ต้องการแสดงบนภาพ
    const lines = [

      formatDate(time.date) +
      (time.verified ? "" : " | เวลาเครื่อง - ไม่ยืนยัน"),

      "พิกัด GPS " + formatGPS(gps)

    ];

    drawWatermark(
      ctx,
      canvas.width,
      canvas.height,
      lines
    );

    // สร้างไฟล์ JPG
    photoBlob = await new Promise(resolve => {

      canvas.toBlob(
        resolve,
        "image/jpeg",
        0.94
      );

    });

    if (!photoBlob) {
      throw Error("สร้างภาพไม่สำเร็จ");
    }

    const d = time.date;

    photoName =
      `GEO_${d.getFullYear()}` +
      `${String(d.getMonth()+1).padStart(2,"0")}` +
      `${String(d.getDate()).padStart(2,"0")}_` +
      `${String(d.getHours()).padStart(2,"0")}` +
      `${String(d.getMinutes()).padStart(2,"0")}` +
      `${String(d.getSeconds()).padStart(2,"0")}.jpg`;

    $("photo").src = URL.createObjectURL(photoBlob);

    $("trustLabel").textContent =
      time.verified
        ? "เวลาอ้างอิงจากเซิร์ฟเวอร์"
        : "คำเตือน: ใช้เวลาเครื่อง ไม่สามารถยืนยันว่าไม่ได้ปรับเวลาย้อนหลัง";

    $("result").classList.remove("hidden");

    $("result").scrollIntoView({
      behavior: "smooth"
    });

    toast("ถ่ายภาพเรียบร้อย");

  } catch (e) {

    toast(e.message || "ถ่ายภาพไม่สำเร็จ");

  } finally {

    $("captureBtn").disabled = false;

  }

}

// บันทึกภาพลงโทรศัพท์
async function savePhoto() {

  if (!photoBlob) return;

  const file = new File(
    [photoBlob],
    photoName,
    { type: "image/jpeg" }
  );

  // รองรับ Share Sheet ของ iPhone
  if (
    navigator.canShare &&
    navigator.canShare({ files: [file] }) &&
    navigator.share
  ) {

    try {

      await navigator.share({
        files: [file],
        title: "Geo Report"
      });

      return;

    } catch (e) {

      if (e.name === "AbortError") return;

    }

  }

  // ดาวน์โหลดสำหรับ Android และเบราว์เซอร์อื่น
  const url = URL.createObjectURL(photoBlob);

  const a = document.createElement("a");

  a.href = url;
  a.download = photoName;

  document.body.appendChild(a);
  a.click();
  a.remove();

  setTimeout(() => URL.revokeObjectURL(url), 10000);

  toast("สั่งบันทึกภาพแล้ว");

}

// ปุ่มต่าง ๆ
$("startBtn").onclick = () => {

  stream ? closeCamera() : openCamera();

};

$("switchBtn").onclick = () => {

  facing =
    facing === "environment"
      ? "user"
      : "environment";

  openCamera();

};

$("captureBtn").onclick = capturePhoto;

$("saveBtn").onclick = savePhoto;

$("retakeBtn").onclick = () => {

  $("result").classList.add("hidden");

};

// สถานะเครือข่าย
window.addEventListener("online", async () => {

  try {
    await syncTime();
  } catch (e) {
    serverOffset = null;
  }

  updateDisplay();

});

window.addEventListener("offline", updateDisplay);

setInterval(updateDisplay, 1000);

// ลงทะเบียน PWA
if ("serviceWorker" in navigator) {

  window.addEventListener("load", () => {

    navigator.serviceWorker.register("./sw.js")
      .catch(err => console.error(err));

  });

}

updateDisplay();
