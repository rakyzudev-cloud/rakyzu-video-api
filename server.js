const express = require('express');
const multer = require('multer');
const { spawn } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const cors = require('cors');

const app = express();
app.use(cors({ origin: process.env.ALLOWED_ORIGIN || '*' }));

const upload = multer({ dest: os.tmpdir(), limits: { fileSize: 500 * 1024 * 1024 } });

app.get('/health', (req, res) => res.json({ ok: true }));

app.post('/compress', upload.single('file'), (req, res) => {
  if (!req.file) return res.status(400).json({ error: 'No file uploaded' });

  const { format = 'mp4', resolution = 'original', crf = '23', videoBitrate, audioBitrate = '128k', useCRF = 'true' } = req.body;

  const inputPath = req.file.path;
  const outputExt = format === 'webm' ? 'webm' : 'mp4';
  const outputPath = path.join(os.tmpdir(), req.file.filename + '-out.' + outputExt);

  const args = ['-i', inputPath];

  if (format === 'mp4') {
    args.push('-c:v', 'libx264');
    if (useCRF === 'true') {
      args.push('-crf', crf, '-preset', 'veryfast');
    } else {
      args.push('-b:v', videoBitrate || '1500k');
    }
    args.push('-c:a', 'aac', '-b:a', audioBitrate, '-movflags', '+faststart');
  } else {
    args.push('-c:v', 'libvpx-vp9');
    if (useCRF === 'true') {
      args.push('-crf', crf, '-b:v', '0');
    } else {
      args.push('-b:v', videoBitrate || '1500k');
    }
    args.push('-c:a', 'libopus', '-b:a', audioBitrate);
  }

  const scaleMap = { '1080': 'scale=-2:1080', '720': 'scale=-2:720', '480': 'scale=-2:480', '360': 'scale=-2:360' };
  if (scaleMap[resolution]) args.push('-vf', scaleMap[resolution]);

  args.push('-y', outputPath);

  const ffmpeg = spawn('ffmpeg', args);
  let stderrLog = '';
  ffmpeg.stderr.on('data', (d) => { stderrLog += d.toString(); });

  ffmpeg.on('close', (code) => {
    fs.unlink(inputPath, () => {});
    if (code !== 0 || !fs.existsSync(outputPath)) {
      console.error('FFmpeg failed:', stderrLog.slice(-500));
      return res.status(500).json({ error: 'Compression failed' });
    }
    res.setHeader('Content-Type', outputExt === 'webm' ? 'video/webm' : 'video/mp4');
    res.setHeader('Content-Disposition', 'attachment; filename="compressed.' + outputExt + '"');
    const stream = fs.createReadStream(outputPath);
    stream.pipe(res);
    stream.on('close', () => fs.unlink(outputPath, () => {}));
  });
});

const PORT = process.env.PORT || 8080;
app.listen(PORT, () => console.log('Server running on port ' + PORT));
