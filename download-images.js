const axios = require('axios');
const fs = require('fs-extra');
const path = require('path');

const BASE_URL = 'https://tourm-react.netlify.app/assets/img/';
const LOCAL_PATH = './public/assets/img/';

// Счетчики для статистики
let totalFiles = 0;
let successCount = 0;
let errorCount = 0;
let skippedCount = 0;

// Минимальный размер файла в байтах (10KB) - если меньше, считаем заглушкой
const MIN_FILE_SIZE = 10000;

// Функция проверки, нужно ли загружать файл
async function shouldDownloadFile(filepath) {
  try {
    const stats = await fs.stat(filepath);
    // Если файл больше минимального размера, считаем что он уже загружен
    if (stats.size > MIN_FILE_SIZE) {
      return false;
    }
    return true; // Файл маленький, вероятно заглушка
  } catch (error) {
    // Файл не существует
    return true;
  }
}

// Функция для загрузки одного файла
async function downloadFile(url, filepath) {
  try {
    // Проверяем, нужно ли загружать файл
    if (!await shouldDownloadFile(filepath)) {
      skippedCount++;
      console.log(`    ⏭️  Пропущен (уже загружен): ${path.basename(filepath)}`);
      return;
    }

    const response = await axios({
      url,
      method: 'GET',
      responseType: 'stream',
      timeout: 30000, // 30 секунд таймаут
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
      }
    });
    
    // Создаем временный файл
    const tempPath = filepath + '.tmp';
    const writer = fs.createWriteStream(tempPath);
    response.data.pipe(writer);
    
    return new Promise((resolve, reject) => {
      writer.on('finish', async () => {
        // Переименовываем временный файл в финальный
        await fs.move(tempPath, filepath, { overwrite: true });
        successCount++;
        console.log(`    ✅ Загружен: ${path.basename(filepath)}`);
        resolve();
      });
      writer.on('error', (error) => {
        fs.unlink(tempPath).catch(() => {}); // Удаляем временный файл при ошибке
        reject(error);
      });
    });
  } catch (error) {
    errorCount++;
    if (error.response && error.response.status === 404) {
      console.log(`    ❌ Не найден на сервере: ${path.basename(filepath)}`);
    } else {
      console.log(`    ⚠️  Ошибка загрузки ${path.basename(filepath)}: ${error.message}`);
    }
  }
}

// Функция для обработки одной директории
async function processDirectory(dirName) {
  const localDir = path.join(LOCAL_PATH, dirName);
  
  // Проверяем существование директории
  if (!await fs.pathExists(localDir)) {
    console.log(`  ⚠️  Директория не существует: ${dirName}`);
    return;
  }
  
  // Получаем список файлов в локальной директории
  const files = await fs.readdir(localDir);
  const imageFiles = files.filter(file => {
    const ext = path.extname(file).toLowerCase();
    return ['.jpg', '.jpeg', '.png', '.svg', '.gif', '.webp', '.avif'].includes(ext);
  });
  
  if (imageFiles.length === 0) {
    console.log(`  📂 Нет изображений для загрузки`);
    return;
  }
  
  // Считаем сколько файлов уже загружено
  let alreadyDownloaded = 0;
  for (const file of imageFiles) {
    const localFile = path.join(localDir, file);
    if (!await shouldDownloadFile(localFile)) {
      alreadyDownloaded++;
    }
  }
  
  console.log(`  📂 Найдено файлов: ${imageFiles.length} (уже загружено: ${alreadyDownloaded})`);
  
  if (alreadyDownloaded === imageFiles.length) {
    console.log(`  ⏭️  Все файлы уже загружены, пропускаем папку`);
    skippedCount += imageFiles.length;
    totalFiles += imageFiles.length;
    return;
  }
  
  totalFiles += imageFiles.length;
  
  // Загружаем каждый файл
  for (const file of imageFiles) {
    const remoteUrl = `${BASE_URL}${dirName}/${file}`;
    const localFile = path.join(localDir, file);
    await downloadFile(remoteUrl, localFile);
    
    // Небольшая задержка между запросами (только для новых загрузок)
    if (await shouldDownloadFile(localFile)) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
}

// Функция для обработки корневых файлов
async function processRootFiles() {
  console.log(`\n📁 Обработка корневых файлов в /assets/img/`);
  
  const files = await fs.readdir(LOCAL_PATH);
  const imageFiles = files.filter(file => {
    const filePath = path.join(LOCAL_PATH, file);
    if (!fs.statSync(filePath).isFile()) return false;
    
    const ext = path.extname(file).toLowerCase();
    return ['.jpg', '.jpeg', '.png', '.svg', '.gif', '.webp', '.avif'].includes(ext);
  });
  
  if (imageFiles.length === 0) {
    console.log(`  📂 Нет корневых изображений для загрузки`);
    return;
  }
  
  // Считаем сколько файлов уже загружено
  let alreadyDownloaded = 0;
  for (const file of imageFiles) {
    const localFile = path.join(LOCAL_PATH, file);
    if (!await shouldDownloadFile(localFile)) {
      alreadyDownloaded++;
    }
  }
  
  console.log(`  📂 Найдено файлов: ${imageFiles.length} (уже загружено: ${alreadyDownloaded})`);
  
  if (alreadyDownloaded === imageFiles.length) {
    console.log(`  ⏭️  Все корневые файлы уже загружены`);
    skippedCount += imageFiles.length;
    totalFiles += imageFiles.length;
    return;
  }
  
  totalFiles += imageFiles.length;
  
  for (const file of imageFiles) {
    const remoteUrl = `${BASE_URL}${file}`;
    const localFile = path.join(LOCAL_PATH, file);
    await downloadFile(remoteUrl, localFile);
    
    // Небольшая задержка между запросами (только для новых загрузок)
    if (await shouldDownloadFile(localFile)) {
      await new Promise(resolve => setTimeout(resolve, 100));
    }
  }
}

// Основная функция
async function downloadAllImages() {
  console.log('🚀 Начинаем загрузку изображений с Netlify...');
  console.log(`📍 Источник: ${BASE_URL}`);
  console.log(`📍 Назначение: ${LOCAL_PATH}`);
  console.log(`⚙️  Минимальный размер файла: ${MIN_FILE_SIZE / 1000}KB`);
  console.log('ℹ️  Файлы больше этого размера будут пропущены\n');
  
  // Получаем список всех директорий в public/assets/img/
  const items = await fs.readdir(LOCAL_PATH);
  const directories = [];
  
  for (const item of items) {
    const itemPath = path.join(LOCAL_PATH, item);
    const stat = await fs.stat(itemPath);
    if (stat.isDirectory()) {
      directories.push(item);
    }
  }
  
  console.log(`📊 Найдено директорий: ${directories.length}\n`);
  
  // Обрабатываем каждую директорию
  for (const dir of directories) {
    console.log(`\n📁 Обработка папки: ${dir}`);
    await processDirectory(dir);
  }
  
  // Обрабатываем корневые файлы
  await processRootFiles();
  
  // Выводим статистику
  console.log('\n' + '='.repeat(50));
  console.log('📊 ИТОГОВАЯ СТАТИСТИКА:');
  console.log('='.repeat(50));
  console.log(`📁 Всего файлов обработано: ${totalFiles}`);
  console.log(`✅ Успешно загружено: ${successCount}`);
  console.log(`⏭️  Пропущено (уже загружены): ${skippedCount}`);
  console.log(`❌ Ошибок загрузки: ${errorCount}`);
  console.log('='.repeat(50));
  
  if (successCount > 0) {
    console.log('\n✨ Новые изображения загружены! Обновите страницу браузера.');
  } else if (skippedCount > 0) {
    console.log('\n✅ Все изображения уже загружены ранее.');
  } else {
    console.log('\n⚠️  Не удалось загрузить изображения. Проверьте подключение к интернету.');
  }
}

// Запуск с обработкой ошибок
downloadAllImages().catch(error => {
  console.error('\n❌ Критическая ошибка:', error.message);
  process.exit(1);
});