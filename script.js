// ======= Game variables =======
let gridSize = 7;       // default medium
let numErrors = 10;
let grid = [];
let moves = 0;
let timer = 0;
let timerInterval = null;
let score = 0;

// ======= DOM refs =======
const gridContainer = document.getElementById("grid");
const movesText = document.getElementById("moves");
const timerText = document.getElementById("timer");
const scoreText = document.getElementById("score");
const resetBtn = document.getElementById("reset");
const levelBtns = document.querySelectorAll(".level-btn");
const infoBtn = document.getElementById("infoBtn");
const infoPanel = document.getElementById("infoPanel");
const solveBtn = document.getElementById("solveBtn");

// ======= Timer =======
function startTimer(){
  clearInterval(timerInterval);
  timer = 0;
  timerText.textContent = `Time: 0s`;
  timerInterval = setInterval(()=>{
    timer++;
    timerText.textContent = `Time: ${timer}s`;
  }, 1000);
}

function stopTimer(){
  clearInterval(timerInterval);
}

// ======= Initialize grid data and UI =======
function initGrid(size = gridSize, errors = numErrors){
  gridSize = size;
  numErrors = errors;

  // create zero grid
  grid = Array.from({length:gridSize}, ()=> Array(gridSize).fill(0));

  // place random errors (allow repeats — harmless)
  for(let i=0;i<numErrors;i++){
    const x = Math.floor(Math.random()*gridSize);
    const y = Math.floor(Math.random()*gridSize);
    grid[x][y] = 1;
  }

  moves = 0;
  score = 0;
  movesText.textContent = `Moves: ${moves}`;
  scoreText.textContent = `Score: ${score}`;
  timerText.textContent = `Time: 0s`;
  renderGrid();
  startTimer();
}

// Render grid DOM
function renderGrid(){
  // configure columns to use flexible 1fr so cells grow responsively
  gridContainer.style.gridTemplateColumns = `repeat(${gridSize}, 1fr)`;
  gridContainer.innerHTML = "";

  for(let x=0;x<gridSize;x++){
    for(let y=0;y<gridSize;y++){
      const div = document.createElement("div");
      div.className = "cell";
      if(grid[x][y] === 1) div.classList.add("error");

      // data coords for solver preview usage
      div.dataset.x = x;
      div.dataset.y = y;

      // click handler
      div.addEventListener("click", ()=>{
        // clear any solver hint highlights when user interacts
        clearHintPreview();
        flipCell(x,y);
        moves++;
        movesText.textContent = `Moves: ${moves}`;
        checkWin();
      });

      gridContainer.appendChild(div);
    }
  }
}

// Toggle value & re-render
function flipCell(x,y){
  const dirs = [[0,0],[1,0],[-1,0],[0,1],[0,-1]];
  dirs.forEach(([dx,dy])=>{
    const nx = x+dx, ny = y+dy;
    if(nx>=0 && nx<gridSize && ny>=0 && ny<gridSize){
      grid[nx][ny] ^= 1;
    }
  });
  renderGrid();
}

// Check win and compute score
function checkWin(){
  const hasError = grid.some(row=> row.includes(1));
  if(!hasError){
    stopTimer();
    score = Math.max(0, 1000 - (moves*10 + timer*5));
    scoreText.textContent = `Score: ${score}`;
    setTimeout(()=> alert(`🎉 All errors corrected!\nMoves: ${moves}\nTime: ${timer}s\nScore: ${score}`), 80);
  }
}

/* =========================
   Solver: build linear system (A · x = b mod 2)
   ========================= */

// build matrix A and vector b from current grid
function buildSystem(gridSize, grid){
  const N = gridSize * gridSize;
  const A = Array.from({length:N}, ()=> Array(N).fill(0));
  const b = Array(N).fill(0);

  function idx(x,y){ return x*gridSize + y; }

  for(let x=0;x<gridSize;x++){
    for(let y=0;y<gridSize;y++){
      const r = idx(x,y);
      // self
      A[r][r] = 1;
      // neighbors
      [[1,0],[-1,0],[0,1],[0,-1]].forEach(([dx,dy])=>{
        const nx = x+dx, ny = y+dy;
        if(nx>=0 && nx<gridSize && ny>=0 && ny<gridSize) {
          A[r][idx(nx,ny)] = 1;
        }
      });
      b[r] = grid[x][y] ? 1 : 0;
    }
  }
  return {A,b};
}

// Gaussian elimination mod 2. returns {solvable, solutionArray}
function solveGF2(A, b){
  const m = A.length;
  const n = A[0].length;
  // create augmented matrix copy M
  const M = A.map((row,i)=> row.slice().concat([b[i]])); // m x (n+1)
  let row = 0;
  const where = Array(n).fill(-1);

  for(let col=0; col<n && row<m; col++){
    // find pivot
    let sel = row;
    while(sel<m && M[sel][col]===0) sel++;
    if(sel===m) continue;
    // swap
    [M[row], M[sel]] = [M[sel], M[row]];
    where[col] = row;

    // eliminate other rows
    for(let i=0;i<m;i++){
      if(i!==row && M[i][col]===1){
        for(let j=col;j<n+1;j++){
          M[i][j] ^= M[row][j];
        }
      }
    }
    row++;
  }

  // check consistency
  for(let i=row;i<m;i++){
    let allZero=true;
    for(let j=0;j<n;j++) if(M[i][j]) { allZero=false; break; }
    if(allZero && M[i][n]===1) return {solvable:false, solution:null};
  }

  // construct solution (free vars = 0)
  const x = Array(n).fill(0);
  for(let j=0;j<n;j++){
    if(where[j] !== -1) x[j] = M[where[j]][n];
    else x[j] = 0;
  }
  return {solvable:true, solution:x};
}

/* ======= Solver UI helpers ====== */

// highlight cells that solver plans to click (preview)
function previewSolution(solution){
  clearHintPreview();
  // solution vector length = n
  solution.forEach((val,k)=>{
    if(val===1){
      const x = Math.floor(k / gridSize);
      const y = k % gridSize;
      // find corresponding cell DOM
      const selector = `.cell[data-x="${x}"][data-y="${y}"]`;
      const cell = gridContainer.querySelector(selector);
      if(cell) cell.classList.add("hint");
    }
  });
}

// clear preview hints
function clearHintPreview(){
  gridContainer.querySelectorAll(".cell.hint").forEach(el=> el.classList.remove("hint"));
}

// apply solution (with simple animation) and count moves
function applySolution(solution, animate=true){
  // convert solution vector to list of (x,y)
  const movesList = [];
  solution.forEach((v,k)=>{
    if(v===1) movesList.push([Math.floor(k/gridSize), k%gridSize]);
  });

  if(animate){
    let i = 0;
    const t = setInterval(()=>{
      if(i >= movesList.length){
        clearInterval(t);
        renderGrid();
        checkWin();
        return;
      }
      const [x,y] = movesList[i++];
      flipCell(x,y); // flipCell re-renders
      moves++;
      movesText.textContent = `Moves: ${moves}`;
    }, 140);
  } else {
    movesList.forEach(([x,y])=>{
      flipCell(x,y);
      moves++;
    });
    renderGrid();
    checkWin();
  }
}

/* ======= Hook up Solve button ======= */
solveBtn.addEventListener("click", ()=>{
  clearHintPreview();
  const sys = buildSystem(gridSize, grid);
  const res = solveGF2(sys.A, sys.b);
  if(!res.solvable){
    alert("No solution exists for this configuration.");
    return;
  }
  const clicks = res.solution.reduce((s,v)=> s+v,0);
  if(clicks === 0){
    alert("Board is already solved.");
    return;
  }

  // preview & confirm
  previewSolution(res.solution);
  const apply = confirm(`Solver found a solution using ${clicks} clicks.\nPress OK to apply the solution (the planned cells are highlighted).`);
  if(!apply){
    clearHintPreview();
    return;
  }

  // apply
  applySolution(res.solution, true);
});

/* ======= other UI hooks ======= */
resetBtn.addEventListener("click", ()=>{
  clearHintPreview();
  initGrid(gridSize, numErrors);
});

levelBtns.forEach(btn=>{
  btn.addEventListener("click", ()=>{
    clearHintPreview();
    const size = parseInt(btn.dataset.size);
    const errors = parseInt(btn.dataset.errors);
    initGrid(size, errors);
  });
});

// info toggle
infoBtn.addEventListener("click", ()=>{
  if(infoPanel.classList.contains("hidden")){
    infoPanel.classList.remove("hidden");
    // allow animation to play
    setTimeout(()=> infoPanel.classList.add("show"), 50);
    infoPanel.setAttribute("aria-hidden","false");
  } else {
    infoPanel.classList.remove("show");
    setTimeout(()=> infoPanel.classList.add("hidden"), 280);
    infoPanel.setAttribute("aria-hidden","true");
  }
});

// init
initGrid(gridSize, numErrors);
