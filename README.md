# Sezan Studio Games

Tarayıcıda oynanan küçük oyun salonu: Harfiyen, Beşlik, Hafıza Kartları, Tek Kart, Kör Sağır Dilsiz ve Ses Taklidi.

Tek dosya: `index.html`. Kurulum gerekmez, dosyayı açman yeterli.

## Render'da yayınlama
Render'da **New → Blueprint** seç ve `averon` deposunu bağla. `render.yaml` bir Node web servisi kurar (`server.js`).
Sunucu sayfayı sunar ve online odaları (oda kodu ile oynama) WebSocket üzerinden çalıştırır.

## Online oynama
1. Bir kişi **Online → Oda kur** der, 5 harfli kod çıkar.
2. Arkadaşı aynı siteyi açar, **Online**'a girer, kodu yazıp **Katıl** der.
3. Oda sahibi oyunu seçer ve başlatır.

Ücretsiz Render planında site 15 dakika kullanılmazsa uyur; ilk açılış 30–60 saniye sürebilir.

## Sesli konuşma
Online odalarda lobiden **Bas konuş** ya da **Hep açık** seçilir. Ses oyunun kendi sunucusu üzerinden iletilir; sadece bu sitede çalışır.

## 3D masa
Kör Sağır Dilsiz'deki 3D oda [three.js](https://threejs.org) ile çizilir (`vendor/three.module.min.js`, MIT lisansı).

## Yerelde çalıştırma
```
npm install
npm start
```
Sonra http://localhost:10000 adresini aç.

## Sezan 3D Stüdyo (`/studio`)

Blok kodlamayla 3D oyun yapma stüdyosu. Sitenin adresinin sonuna `/studio` yazınca açılır.

- Sahne düzenleyici: küp, küre, plaka, rampa, para, ağaç, bitiş bayrağı, yazı, ışık, 3D model (.glb) ve fotoğraf.
- Her nesnenin kendi blok kodu var (Blockly). Olaylar: oyun başlayınca, her karede, oyuncu değince, dokununca, tuşa basınca, haber gelince.
- Ana ekran, kazanma ve kaybetme ekranları düzenlenebilir.
- Oyunlar cihazda (IndexedDB) saklanır; dosya olarak indirilebilir.
- **Yayınla**: oyun sunucuya kaydedilir (`/api/games`) ve Sezan Studio Games'teki Topluluk Oyunları bölümünde çıkar.
- Not: Render'ın ücretsiz planında disk kalıcı değildir; sunucu yeniden başlarsa yayınlanan oyunlar silinebilir. Kalıcı olması için Render'da "Disk" eklenip `DATA_DIR` o diske yönlendirilmeli (ücretli) ya da bir veritabanı kullanılmalı.
