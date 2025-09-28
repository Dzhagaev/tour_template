const axios = require('axios');
const fs = require('fs-extra');
const path = require('path');

const BASE_URL = 'https://tourm-react.netlify.app/assets/img/bg/';
const LOCAL_PATH = './public/assets/img/bg/';

// Счетчики для статистики
let totalFiles = 0;
let successCount = 0;
let errorCount = 0;

// Функция для загрузки одного файла (принудительно)
async function downloadFile(url, filepath) {
  try {
    console.log(`  ⬇️  Загружаем: ${path.basename(filepath)}`);
    
    const response = await axios({
      url,
      method: 'GET',
      responseType: 'stream',
      timeout: 60000, // 60 секунд таймаут для больших файлов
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
        const stats = await fs.stat(filepath);
        const sizeMB = (stats.size / (1024 * 1024)).toFixed(2);
        successCount++;
        console.log(`    ✅ Загружен: ${path.basename(filepath)} (${sizeMB} MB)`);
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
    } else if (error.code === 'ECONNABORTED') {
      console.log(`    ⚠️  Таймаут при загрузке: ${path.basename(filepath)}`);
    } else {
      console.log(`    ⚠️  Ошибка загрузки ${path.basename(filepath)}: ${error.message}`);
    }
  }
}

// Основная функция
async function forceDownloadBgImages() {
  console.log('🚀 Принудительная загрузка баннеров из папки /bg/');
  console.log(`📍 Источник: ${BASE_URL}`);
  console.log(`📍 Назначение: ${LOCAL_PATH}`);
  console.log('⚠️  ВСЕ файлы будут перезаписаны!\n');
  
  // Проверяем существование директории
  if (!await fs.pathExists(LOCAL_PATH)) {
    console.error(`❌ Директория не существует: ${LOCAL_PATH}`);
    return;
  }
  
  // Получаем список файлов в локальной директории
  const files = await fs.readdir(LOCAL_PATH);
  const imageFiles = files.filter(file => {
    const ext = path.extname(file).toLowerCase();
    return ['.jpg', '.jpeg', '.png', '.svg', '.gif', '.webp'].includes(ext);
  });
  
  totalFiles = imageFiles.length;
  console.log(`📊 Найдено файлов для обновления: ${totalFiles}\n`);
  
  if (imageFiles.length === 0) {
    console.log('⚠️  Нет файлов для загрузки');
    return;
  }
  
  // Создаем резервную копию текущих файлов
  const backupDir = './public/assets/img/bg_backup/';
  console.log(`📁 Создаем резервную копию в: ${backupDir}`);
  await fs.ensureDir(backupDir);
  
  // Копируем текущие файлы в backup
  for (const file of imageFiles) {
    const srcFile = path.join(LOCAL_PATH, file);
    const backupFile = path.join(backupDir, file);
    await fs.copy(srcFile, backupFile, { overwrite: true });
  }
  console.log(`✅ Резервная копия создана\n`);
  
  console.log('📥 Начинаем загрузку новых файлов:\n');
  
  // Загружаем каждый файл
  for (let i = 0; i < imageFiles.length; i++) {
    const file = imageFiles[i];
    console.log(`[${i + 1}/${totalFiles}] Обработка: ${file}`);
    
    const remoteUrl = `${BASE_URL}${file}`;
    const localFile = path.join(LOCAL_PATH, file);
    
    await downloadFile(remoteUrl, localFile);
    
    // Задержка между запросами
    if (i < imageFiles.length - 1) {
      await new Promise(resolve => setTimeout(resolve, 200));
    }
  }
  
  // Выводим статистику
  console.log('\n' + '='.repeat(50));
  console.log('📊 ИТОГОВАЯ СТАТИСТИКА:');
  console.log('='.repeat(50));
  console.log(`📁 Всего файлов обработано: ${totalFiles}`);
  console.log(`✅ Успешно загружено: ${successCount}`);
  console.log(`❌ Ошибок загрузки: ${errorCount}`);
  console.log('='.repeat(50));
  
  if (successCount > 0) {
    console.log('\n✨ Баннеры успешно обновлены!');
    console.log('💾 Старые файлы сохранены в: ./public/assets/img/bg_backup/');
    console.log('🌐 Обновите страницу браузера (Ctrl+F5), чтобы увидеть изменения.');
  }
  
  if (errorCount > 0) {
    console.log('\n⚠️  Некоторые файлы не удалось загрузить.');
    console.log('Вы можете восстановить их из резервной копии при необходимости.');
  }
}

// Запуск с обработкой ошибок
forceDownloadBgImages().catch(error => {
  console.error('\n❌ Критическая ошибка:', error.message);
  process.exit(1);
});