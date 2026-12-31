// ==UserScript==
// @name         YouTube 捲動自動浮動小窗 (v5.22 可拖曳 + 圖層與高度完美修復版)
// @namespace    http://tampermonkey.net/
// @version      5.23
// @description  基於 5.16 Final 核心。修復導覽列與選單圖層、隱藏深色模式微光黑框、動態鎖定原位高度防塌陷，並支援左鍵拖曳至網頁任意位置
// @author       AI Assistant
// @match        https://*.youtube.com/watch*
// @icon         https://www.google.com/s2/favicons?domain=youtube.com
// @grant        none
// @run-at       document-end
// @license      MIT
// @downloadURL  https://github.com/appli2638/youtube-auto-bilibili-miniplayer/raw/refs/heads/main/youtube-pip.user.js
// @updateURL    https://github.com/appli2638/youtube-auto-bilibili-miniplayer/raw/refs/heads/main/youtube-pip.user.js
// ==/UserScript==

(function() {
    'use strict';

    // 定義所有可切換的尺寸（從大到小排列）
    const sizes = [
        { w: 1000, h: 562 }, // 0: 最大尺寸（預設初始尺寸）
        { w: 850,  h: 478 }, // 1
        { w: 700,  h: 394 }, // 2
        { w: 550,  h: 310 }, // 3
        { w: 400,  h: 225 }  // 4: 最小尺寸（紅框就是這個大小）
    ];

    let sizeIndex = 0;

    // 拖曳狀態變數
    let isPointerDown = false;
    let isDragging = false;
    let suppressNextClick = false;
    let dragStartX = 0;
    let dragStartY = 0;
    let startLeft = 0;
    let startTop = 0;
    let activePipPlayer = null;

    const style = document.createElement('style');
    style.textContent = `
/* 1. 浮動小窗大容器 */
.force-bili-pip {
    position: fixed !important;
    bottom: 24px !important;
    right: 24px !important;
    width: 1000px !important;
    height: 562px !important;
    z-index: 2147483647 !important;
    box-shadow: 0px 10px 40px rgba(0,0,0,0.6) !important;
    border-radius: 12px !important;
    background-color: #000 !important;
    transition: none !important;
    animation: none !important;
    transform: none !important;
    cursor: grab !important;
}
.force-bili-pip.is-dragging {
    cursor: grabbing !important;
    user-select: none !important;
}
.force-bili-pip.user-zooming {
    transition: width 0.12s ease-out, height 0.12s ease-out !important;
}

/* 提示字樣 */
.force-bili-pip::before {
    content: "提示: 左鍵按住可拖曳 | Ctrl + 滾輪 可縮放";
    position: absolute;
    top: -25px;
    right: 10px;
    background: rgba(0,0,0,0.8);
    color: #fff;
    padding: 2px 8px;
    font-size: 11px;
    border-radius: 4px;
    opacity: 0;
    transition: opacity 0.2s;
    pointer-events: none;
    z-index: 2147483647;
}
.force-bili-pip:hover::before {
    opacity: 1;
}

/* 2. 解鎖祖先節點 */
.yt-pip-parent-unlock {
    z-index: 99999 !important;
    overflow: visible !important;
}

/* 強制讓頂部導覽列與所有下拉選單（頭像、通知、更多選項）永遠蓋過頁面內容區 */
#masthead-container,
ytd-masthead,
ytd-popup-container,
tp-yt-iron-dropdown,
tp-yt-app-drawer,
#guide,
ytd-guide-renderer {
    z-index: 200000 !important;
}

/* 局部外殼保持透明且不溢出，但不強行壓扁高度（高度改由 JS 動態鎖定） */
ytd-player.yt-pip-parent-unlock,
#player.yt-pip-parent-unlock,
#player-container.yt-pip-parent-unlock,
#player-container-outer.yt-pip-parent-unlock,
#player-container-inner.yt-pip-parent-unlock,
#player-theater-container.yt-pip-parent-unlock {
    background: transparent !important;
    background-color: transparent !important;
    box-shadow: none !important;
    overflow: hidden !important;
}

/* 徹底隱藏深色模式下會溢出造成黑框與光暈的「微光效果（Ambient Mode）」容器 */
#cinematics,
#cinematics-container,
ytd-watch-flexy #cinematics,
.ytp-ambient-mode-canvas {
    display: none !important;
    opacity: 0 !important;
    visibility: hidden !important;
    pointer-events: none !important;
}

/* 3. 強制小窗內的所有影音容器填滿 */
.force-bili-pip video,
.force-bili-pip .html5-video-container {
    width: 100% !important;
    height: 100% !important;
    left: 0 !important;
    top: 0 !important;
    object-fit: contain !important;
    transform: none !important;
    transition: none !important;
    animation: none !important;
}

.force-bili-pip .ytp-chrome-bottom {
    width: calc(100% - 24px) !important;
    left: 12px !important;
    right: 12px !important;
    top: auto !important;
    bottom: 0 !important;
    transition: none !important;
    cursor: default !important;
}

.force-bili-pip #cinematic,
.force-bili-pip .ytp-glow-effect,
.force-bili-pip canvas {
    display: none !important;
    opacity: 0 !important;
}

/* 4. 半透明紅框預覽元件 */
.pip-min-size-preview {
    position: absolute !important;
    bottom: 0 !important;
    right: 0 !important;
    width: 400px !important;
    height: 225px !important;
    border: 3px solid rgba(255, 0, 0, 0.8) !important;
    background-color: rgba(255, 0, 0, 0.15) !important;
    border-radius: 0 0 12px 0 !important;
    box-sizing: border-box !important;
    display: none !important;
    pointer-events: none !important;
    z-index: 2147483647 !important;
}

.pip-min-size-preview::after {
    content: "⤡" !important;
    position: absolute !important;
    top: 6px !important;
    left: 8px !important;
    background: none !important;
    border: none !important;
    box-shadow: none !important;
    color: rgba(255, 0, 0, 0.28) !important;
    text-shadow: 1px 1px 1px rgba(0, 0, 0, 0.4) !important;
    font-size: 22px !important;
    font-weight: bold !important;
}

.force-bili-pip.show-preview .pip-min-size-preview {
    display: block !important;
}
`;
    document.head.appendChild(style);

    function toggleParentUnlock(element, add) {
        let parent = element.parentElement;
        while (parent && parent.tagName !== 'BODY') {
            if (add) {
                parent.classList.add('yt-pip-parent-unlock');
            } else {
                parent.classList.remove('yt-pip-parent-unlock');
            }
            parent = parent.parentElement;
        }
    }

    function clampPosition(player, left, top) {
        const rect = player.getBoundingClientRect();
        const maxLeft = Math.max(0, window.innerWidth - rect.width);
        const maxTop = Math.max(0, window.innerHeight - rect.height);
        return {
            left: Math.min(Math.max(0, left), maxLeft),
            top: Math.min(Math.max(0, top), maxTop)
        };
    }

    function updatePipSize(player, direction) {
        if (direction === 'zoomIn') {
            if (sizeIndex > 0) sizeIndex--;
            else return;
        } else if (direction === 'zoomOut') {
            if (sizeIndex < sizes.length - 1) sizeIndex++;
            else return;
        }
        player.classList.add('user-zooming');
        player.style.setProperty('width', `${sizes[sizeIndex].w}px`, 'important');
        player.style.setProperty('height', `${sizes[sizeIndex].h}px`, 'important');

        // 如果已經被拖曳改用 left/top 定位，縮放時同步校正避免超出螢幕
        if (player.style.getPropertyValue('left')) {
            const rect = player.getBoundingClientRect();
            const pos = clampPosition(player, rect.left, rect.top);
            player.style.setProperty('left', `${pos.left}px`, 'important');
            player.style.setProperty('top', `${pos.top}px`, 'important');
        }

        window.dispatchEvent(new Event('resize'));
    }

    function handleKeyDown(e) {
        if (e.key === 'Control' && activePipPlayer) {
            activePipPlayer.classList.add('show-preview');
        }
    }

    function handleKeyUp(e) {
        if (e.key === 'Control' && activePipPlayer) {
            activePipPlayer.classList.remove('show-preview');
        }
    }

    function handleMouseDown(e) {
        if (!activePipPlayer || e.button !== 0) return;

        // 排除底部控制列、按鈕與選單，避免影響進度條拖曳與播放按鈕
        if (e.target.closest('.ytp-chrome-bottom, .ytp-popup, .ytp-panel, button, a, input')) {
            return;
        }

        const rect = activePipPlayer.getBoundingClientRect();
        isPointerDown = true;
        isDragging = false;
        dragStartX = e.clientX;
        dragStartY = e.clientY;
        startLeft = rect.left;
        startTop = rect.top;
    }

    function handleMouseMove(e) {
        if (!isPointerDown || !activePipPlayer) return;

        const dx = e.clientX - dragStartX;
        const dy = e.clientY - dragStartY;

        // 移動超過 4px 才正式進入拖曳模式，保留單純左鍵點擊暫停/播放的功能
        if (!isDragging && Math.hypot(dx, dy) > 4) {
            isDragging = true;
            activePipPlayer.classList.add('is-dragging');
            activePipPlayer.classList.remove('user-zooming');
        }

        if (isDragging) {
            e.preventDefault();
            const pos = clampPosition(activePipPlayer, startLeft + dx, startTop + dy);
            activePipPlayer.style.setProperty('right', 'auto', 'important');
            activePipPlayer.style.setProperty('bottom', 'auto', 'important');
            activePipPlayer.style.setProperty('left', `${pos.left}px`, 'important');
            activePipPlayer.style.setProperty('top', `${pos.top}px`, 'important');
        }
    }

    function handleMouseUp() {
        if (!isPointerDown) return;
        isPointerDown = false;

        if (isDragging) {
            isDragging = false;
            suppressNextClick = true;
            if (activePipPlayer) {
                activePipPlayer.classList.remove('is-dragging');
            }
            setTimeout(() => {
                suppressNextClick = false;
            }, 50);
        }
    }

    function handleClickCapture(e) {
        if (suppressNextClick) {
            e.preventDefault();
            e.stopPropagation();
            suppressNextClick = false;
        }
    }

    window.addEventListener('keydown', handleKeyDown);
    window.addEventListener('keyup', handleKeyUp);
    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);

    window.addEventListener('scroll', () => {
        const videoElement = document.querySelector('video');
        const playerContainer = document.querySelector('#player-container-outer, #player-container, ytd-player');
        if (!videoElement || !playerContainer) return;

        const containerRect = playerContainer.getBoundingClientRect();
        const actualPlayer = videoElement.closest('.html5-video-player');
        if (!actualPlayer) return;

        if (containerRect.bottom < 0) {
            if (!actualPlayer.classList.contains('force-bili-pip')) {
                // 先記錄原本影片還在原位時的真實高度，避免變成 fixed 後外殼塌陷
                const originalHeight = containerRect.height;
                playerContainer.style.setProperty('min-height', `${originalHeight}px`, 'important');

                actualPlayer.classList.add('force-bili-pip');
                toggleParentUnlock(actualPlayer, true);
                activePipPlayer = actualPlayer;

                let previewBox = actualPlayer.querySelector('.pip-min-size-preview');
                if (!previewBox) {
                    previewBox = document.createElement('div');
                    previewBox.className = 'pip-min-size-preview';
                    actualPlayer.appendChild(previewBox);
                }

                actualPlayer.onwheel = (e) => {
                    if (e.ctrlKey) {
                        e.preventDefault();
                        e.stopPropagation();
                        if (e.deltaY < 0) {
                            updatePipSize(actualPlayer, 'zoomIn');
                        } else {
                            updatePipSize(actualPlayer, 'zoomOut');
                        }
                    }
                };

                actualPlayer.addEventListener('mousedown', handleMouseDown);
                actualPlayer.addEventListener('click', handleClickCapture, true);
                actualPlayer.onmouseleave = () => {
                    actualPlayer.classList.remove('show-preview');
                };

                window.dispatchEvent(new Event('resize'));
            }
        } else {
            if (actualPlayer.classList.contains('force-bili-pip')) {
                // 還原原位容器高度鎖定
                playerContainer.style.removeProperty('min-height');

                actualPlayer.classList.remove('force-bili-pip', 'user-zooming', 'show-preview', 'is-dragging');
                toggleParentUnlock(actualPlayer, false);

                actualPlayer.onwheel = null;
                actualPlayer.onmouseleave = null;
                actualPlayer.removeEventListener('mousedown', handleMouseDown);
                actualPlayer.removeEventListener('click', handleClickCapture, true);

                const previewBox = actualPlayer.querySelector('.pip-min-size-preview');
                if (previewBox) previewBox.remove();

                sizeIndex = 0;
                actualPlayer.style.removeProperty('width');
                actualPlayer.style.removeProperty('height');
                actualPlayer.style.removeProperty('left');
                actualPlayer.style.removeProperty('top');
                actualPlayer.style.removeProperty('right');
                actualPlayer.style.removeProperty('bottom');

                isPointerDown = false;
                isDragging = false;
                activePipPlayer = null;

                window.dispatchEvent(new Event('resize'));
            }
        }
    });
})();
