import React, { useState, useEffect, useCallback, useRef } from 'react';

// 段階6: 高度な機能（並列動作対応）
interface Elevator {
  id: number;
  currentFloor: number;
  direction: 'up' | 'down' | 'idle';
  passengers: number;
  isWorking: boolean;
  targetFloor?: number;
  isMoving: boolean;
  assignedRequests: number[]; // 割り当てられた要求IDのリスト
}

interface Request {
  id: number;
  floor: number;
  direction: 'up' | 'down';
  priority: number;
  timestamp: number;
  status: 'waiting' | 'processing' | 'completed';
  waitTime: number;
  isEmergency: boolean;
  assignedElevator?: number; // 割り当てられたエレベーターID
}

interface ScoreResult {
  elevatorId: number;
  distanceScore: number;
  directionScore: number;
  loadScore: number;
  totalScore: number;
}

interface Statistics {
  totalRequests: number;
  completedRequests: number;
  averageWaitTime: number;
  emergencyRequests: number;
  systemEfficiency: number;
}

// 段階7: フローチャート連動表示用のインターフェース
interface FlowchartStep {
  id: string;
  title: string;
  description: string;
  group: 'monitoring' | 'priority' | 'scoring' | 'control' | 'fault';
  isActive: boolean;
  isCompleted: boolean;
}

function App() {
  // 段階6: エレベーター状態管理（並列動作対応）
  const [elevators, setElevators] = useState<Elevator[]>([
    { id: 1, currentFloor: 1, direction: 'idle', passengers: 0, isWorking: true, isMoving: false, assignedRequests: [] },
    { id: 2, currentFloor: 1, direction: 'idle', passengers: 0, isWorking: true, isMoving: false, assignedRequests: [] },
    { id: 3, currentFloor: 1, direction: 'idle', passengers: 0, isWorking: true, isMoving: false, assignedRequests: [] }
  ]);

  const [requests, setRequests] = useState<Request[]>([]);
  const [nextRequestId, setNextRequestId] = useState(1);
  const [currentScores, setCurrentScores] = useState<ScoreResult[]>([]);
  const [selectedElevator, setSelectedElevator] = useState<number | null>(null);
  const [processingRequest, setProcessingRequest] = useState<Request | null>(null);
  const [currentScoringRequest, setCurrentScoringRequest] = useState<Request | null>(null);
  const [statistics, setStatistics] = useState<Statistics>({
    totalRequests: 0,
    completedRequests: 0,
    averageWaitTime: 0,
    emergencyRequests: 0,
    systemEfficiency: 100
  });

  // 最新の状態を参照するためのref
  const requestsRef = useRef<Request[]>([]);
  const elevatorsRef = useRef<Elevator[]>([]);

  // 段階7: フローチャートステップの定義
  const [currentFlowchartStep, setCurrentFlowchartStep] = useState<string>('idle');
  const [isStepMode, setIsStepMode] = useState<boolean>(false);
  const [isPaused, setIsPaused] = useState<boolean>(false);
  const [stepQueue, setStepQueue] = useState<string[]>([]);
  const [currentStepIndex, setCurrentStepIndex] = useState<number>(0);
  const [flowchartSteps] = useState<FlowchartStep[]>([
    // 処理グループ1: システム監視・呼び出し受付
    { id: 'monitoring', title: 'システム状態監視', description: 'エレベーターの状態を監視中', group: 'monitoring', isActive: false, isCompleted: false },
    { id: 'call_received', title: '呼び出し受付', description: '呼び出しボタンが押されました', group: 'monitoring', isActive: false, isCompleted: false },
    { id: 'record_info', title: '呼び出し情報記録', description: '発信階・方向・時刻を記録', group: 'monitoring', isActive: false, isCompleted: false },
    
    // 処理グループ2: 優先度決定アルゴリズム
    { id: 'check_multiple', title: '複数呼び出し確認', description: '同時に複数の呼び出しがあるか確認', group: 'priority', isActive: false, isCompleted: false },
    { id: 'analyze_requests', title: '呼び出し要求分析', description: '要求の詳細を分析中', group: 'priority', isActive: false, isCompleted: false },
    { id: 'determine_priority', title: '緊急性判定', description: '緊急度に基づいて優先度を決定', group: 'priority', isActive: false, isCompleted: false },
    { id: 'queue_registration', title: '優先度付きキュー登録', description: '要求を優先度順にキューに登録', group: 'priority', isActive: false, isCompleted: false },
    
    // 処理グループ3: スコア算出・エレベーター選択
    { id: 'check_elevators', title: '全エレベーター状態確認', description: '稼働中のエレベーターを確認', group: 'scoring', isActive: false, isCompleted: false },
    { id: 'exclude_faulty', title: '故障機除外', description: '故障中のエレベーターを除外', group: 'scoring', isActive: false, isCompleted: false },
    { id: 'calculate_scores', title: 'スコア計算', description: '各エレベーターのスコアを計算中', group: 'scoring', isActive: false, isCompleted: false },
    { id: 'compare_scores', title: 'スコア比較', description: '最高スコアのエレベーターを決定', group: 'scoring', isActive: false, isCompleted: false },
    { id: 'tiebreaker', title: 'タイブレーカー適用', description: '同点の場合の判定処理', group: 'scoring', isActive: false, isCompleted: false },
    
    // 処理グループ4: エレベーター運行制御
    { id: 'send_command', title: '指令送信', description: '選択されたエレベーターに指令を送信', group: 'control', isActive: false, isCompleted: false },
    { id: 'start_movement', title: '移動開始', description: 'エレベーターの移動を開始', group: 'control', isActive: false, isCompleted: false },
    { id: 'check_arrival', title: '到着確認', description: '目標階への到着を確認', group: 'control', isActive: false, isCompleted: false },
    { id: 'door_operation', title: 'ドア操作', description: 'ドアの開閉を実行', group: 'control', isActive: false, isCompleted: false },
    
    // 処理グループ5: 異常・故障対応処理
    { id: 'fault_detection', title: '故障検知', description: '故障の種類を判定', group: 'fault', isActive: false, isCompleted: false },
    { id: 'emergency_response', title: '緊急対応', description: '緊急時の対応処理を実行', group: 'fault', isActive: false, isCompleted: false }
  ]);

  // 段階6: 統計情報の更新
  useEffect(() => {
    const completedRequests = requests.filter(req => req.status === 'completed');
    const emergencyRequests = requests.filter(req => req.isEmergency);
    const totalWaitTime = completedRequests.reduce((sum, req) => sum + req.waitTime, 0);
    const avgWaitTime = completedRequests.length > 0 ? totalWaitTime / completedRequests.length : 0;
    const efficiency = requests.length > 0 ? (completedRequests.length / requests.length) * 100 : 100;

    setStatistics({
      totalRequests: requests.length,
      completedRequests: completedRequests.length,
      averageWaitTime: Math.round(avgWaitTime),
      emergencyRequests: emergencyRequests.length,
      systemEfficiency: Math.round(efficiency)
    });

    // refを更新
    requestsRef.current = requests;
    elevatorsRef.current = elevators;
  }, [requests, elevators]);

  // 段階5: 待機時間の更新
  useEffect(() => {
    const interval = setInterval(() => {
      setRequests(prev => prev.map(request => ({
        ...request,
        waitTime: Math.floor((Date.now() - request.timestamp) / 1000)
      })));
    }, 1000); // 1秒間隔で待機時間更新

    return () => clearInterval(interval);
  }, []);

  // 段階6: 初期化確認
  useEffect(() => {
    console.log('Initial elevator state:', elevators);
  }, []);

  // 段階7: フローチャートステップ更新関数
  const updateFlowchartStep = (stepId: string) => {
    console.log(`Flowchart step: ${stepId}`);
    
    if (isStepMode) {
      // ステップ実行モードの場合、キューに追加
      setStepQueue(prev => [...prev, stepId]);
    } else {
      // 通常モードの場合、即座に更新
      setCurrentFlowchartStep(stepId);
    }
  };

  // 段階8: ステップ実行モード制御関数
  const toggleStepMode = () => {
    setIsStepMode(!isStepMode);
    if (!isStepMode) {
      // ステップモードに切り替える場合、現在のステップをクリア
      setStepQueue([]);
      setCurrentStepIndex(0);
      setIsPaused(false);
    }
  };

  const pauseExecution = () => {
    setIsPaused(true);
  };

  const resumeExecution = () => {
    setIsPaused(false);
  };

  const nextStep = () => {
    if (stepQueue.length > currentStepIndex) {
      const nextStepId = stepQueue[currentStepIndex];
      setCurrentFlowchartStep(nextStepId);
      setCurrentStepIndex(prev => prev + 1);
      
      // ステップに応じて実際の処理を実行
      executeStepAction(nextStepId);
    }
  };

  // 段階8: ステップ実行時の実際の処理
  const executeStepAction = (stepId: string) => {
    switch (stepId) {
      case 'record_info':
        // 呼び出し情報記録 - 既に完了済み
        break;
      case 'check_multiple':
        // 複数呼び出し確認 - 既に完了済み
        break;
      case 'analyze_requests':
        // 呼び出し要求分析 - 既に完了済み
        break;
      case 'determine_priority':
        // 緊急性判定 - 既に完了済み
        break;
      case 'queue_registration':
        // 優先度付きキュー登録 - 既に完了済み
        break;
      case 'check_elevators':
        // 全エレベーター状態確認
        console.log('Checking elevator status...');
        break;
      case 'exclude_faulty':
        // 故障機除外
        console.log('Excluding faulty elevators...');
        break;
      case 'calculate_scores':
        // スコア計算
        console.log('Calculating scores...');
        // 実際のスコア計算を実行
        executeScoreCalculation();
        break;
      case 'compare_scores':
        // スコア比較
        console.log('Comparing scores...');
        break;
      case 'send_command':
        // 指令送信
        console.log('Sending command...');
        executeElevatorAssignment();
        break;
      case 'start_movement':
        // 移動開始
        console.log('Starting movement...');
        executeElevatorMovement();
        break;
      case 'move_elevator':
        // エレベーター移動（1階ずつ）
        console.log('Moving elevator one step...');
        moveElevatorOneStep();
        break;
      default:
        console.log(`Unknown step: ${stepId}`);
    }
  };

  const resetSteps = () => {
    setStepQueue([]);
    setCurrentStepIndex(0);
    setCurrentFlowchartStep('idle');
    setIsPaused(false);
  };

  // 段階8: ステップ実行時の実際の処理関数
  const executeScoreCalculation = () => {
    // 現在の要求に対してスコア計算を実行
    const currentRequests = requestsRef.current;
    const currentElevators = elevatorsRef.current;
    
    const waitingRequests = currentRequests.filter(req => req.status === 'waiting');
    if (waitingRequests.length > 0) {
      const request = waitingRequests[0]; // 最初の待機要求
      const availableElevators = currentElevators.filter(elevator => 
        elevator.isWorking && elevator.assignedRequests.length < 3
      );
      
      if (availableElevators.length > 0) {
        const scores = availableElevators.map(elevator => 
          calculateScore(elevator, request.floor, request.direction)
        );
        
        setCurrentScores(scores);
        setCurrentScoringRequest(request);
      }
    }
  };

  const executeElevatorAssignment = () => {
    // エレベーター割り当てを実行
    const currentRequests = requestsRef.current;
    const currentElevators = elevatorsRef.current;
    
    const waitingRequests = currentRequests.filter(req => req.status === 'waiting');
    if (waitingRequests.length > 0) {
      const request = waitingRequests[0];
      const availableElevators = currentElevators.filter(elevator => 
        elevator.isWorking && elevator.assignedRequests.length < 3
      );
      
      if (availableElevators.length > 0) {
        const scores = availableElevators.map(elevator => 
          calculateScore(elevator, request.floor, request.direction)
        );
        
        const bestScore = scores.reduce((max, score) => 
          score.totalScore > max.totalScore ? score : max
        );
        
        const selectedElevator = availableElevators.find(e => e.id === bestScore.elevatorId);
        if (selectedElevator) {
          // 要求を処理中に変更
          setRequests(prev => prev.map(req => 
            req.id === request.id ? { ...req, status: 'processing', assignedElevator: selectedElevator.id } : req
          ));

          // エレベーターに要求を追加
          setElevators(prev => prev.map(elevator => {
            if (elevator.id === selectedElevator.id) {
              return {
                ...elevator,
                assignedRequests: [...elevator.assignedRequests, request.id]
              };
            }
            return elevator;
          }));

          setSelectedElevator(selectedElevator.id);
        }
      }
    }
  };

  const executeElevatorMovement = () => {
    // エレベーター移動を実行
    const currentRequests = requestsRef.current;
    const currentElevators = elevatorsRef.current;
    
    const processingRequests = currentRequests.filter(req => req.status === 'processing');
    if (processingRequests.length > 0) {
      const request = processingRequests[0];
      const elevator = currentElevators.find(e => e.id === request.assignedElevator);
      
      if (elevator) {
        setElevators(prev => prev.map(e => {
          if (e.id === elevator.id) {
            return {
              ...e,
              targetFloor: request.floor,
              isMoving: true,
              direction: request.floor > e.currentFloor ? 'up' : 'down'
            };
          }
          return e;
        }));

        // ステップモードの場合、移動ステップをキューに追加
        if (isStepMode) {
          const distance = Math.abs(elevator.currentFloor - request.floor);
          const moveSteps = Array(distance).fill('move_elevator');
          setStepQueue(prev => [...prev, ...moveSteps]);
        }
      }
    }
  };

  // 段階8: ステップモードでのエレベーター移動
  const moveElevatorOneStep = () => {
    setElevators(prev => prev.map(elevator => {
      if (elevator.isMoving && elevator.targetFloor !== undefined) {
        const currentFloor = elevator.currentFloor;
        const targetFloor = elevator.targetFloor;
        
        if (currentFloor === targetFloor) {
          // 目標階に到着
          return {
            ...elevator,
            isMoving: false,
            direction: 'idle',
            targetFloor: undefined
          };
        } else {
          // 1階ずつ移動
          const newFloor = currentFloor < targetFloor ? currentFloor + 1 : currentFloor - 1;
          return {
            ...elevator,
            currentFloor: newFloor
          };
        }
      }
      return elevator;
    }));
  };

  // 段階6: 故障シミュレーション
  const toggleElevatorFault = (elevatorId: number) => {
    console.log(`Toggling fault for elevator ${elevatorId}`);
    setElevators(prev => prev.map(elevator => {
      if (elevator.id === elevatorId) {
        const newWorkingState = !elevator.isWorking;
        console.log(`Elevator ${elevatorId} ${newWorkingState ? 'recovered' : 'faulted'}`);
        return {
          ...elevator,
          isWorking: newWorkingState,
          isMoving: false,
          targetFloor: undefined,
          direction: 'idle',
          assignedRequests: []
        };
      }
      return elevator;
    }));
  };

  // 段階6: 緊急要求処理
  const handleEmergencyCall = (floor: number, direction: 'up' | 'down') => {
    console.log(`EMERGENCY: Floor ${floor} called for ${direction}`);
    
    const emergencyRequest: Request = {
      id: nextRequestId,
      floor,
      direction,
      priority: 100, // 緊急優先度100点
      timestamp: Date.now(),
      status: 'waiting',
      waitTime: 0,
      isEmergency: true
    };

    setRequests(prev => [emergencyRequest, ...prev]); // 緊急要求を最優先に
    setNextRequestId(prev => prev + 1);
  };

  // 段階6: システムリセット
  const resetSystem = () => {
    console.log('Resetting system');
    setElevators([
      { id: 1, currentFloor: 1, direction: 'idle', passengers: 0, isWorking: true, isMoving: false, assignedRequests: [] },
      { id: 2, currentFloor: 1, direction: 'idle', passengers: 0, isWorking: true, isMoving: false, assignedRequests: [] },
      { id: 3, currentFloor: 1, direction: 'idle', passengers: 0, isWorking: true, isMoving: false, assignedRequests: [] }
    ]);
    setRequests([]);
    setNextRequestId(1);
    setCurrentScores([]);
    setSelectedElevator(null);
    setProcessingRequest(null);
    setCurrentFlowchartStep('idle');
  };

  // 段階6: 並列動作アルゴリズム - 要求をエレベーターに割り当て
  const assignRequestsToElevators = useCallback(() => {
    console.log('=== assignRequestsToElevators called ===');
    
    // 段階7: フローチャートステップ更新
    updateFlowchartStep('check_elevators');
    
    // refから最新の状態を取得
    const currentRequests = requestsRef.current;
    const currentElevators = elevatorsRef.current;
    
    console.log('Current requests:', currentRequests);
    console.log('Current elevators:', currentElevators);
    
    const waitingRequests = currentRequests.filter(req => req.status === 'waiting');
    console.log(`Found ${waitingRequests.length} waiting requests:`, waitingRequests);
    
    if (waitingRequests.length === 0) {
      console.log('No waiting requests found');
      updateFlowchartStep('monitoring');
      return;
    }

    // 優先度でソート（高い優先度が先）
    const sortedRequests = waitingRequests.sort((a, b) => {
      if (a.priority === b.priority) {
        return b.waitTime - a.waitTime;
      }
      return b.priority - a.priority;
    });

    console.log('Sorted requests:', sortedRequests);

    // 各要求に対して最適なエレベーターを割り当て
    sortedRequests.forEach(request => {
      // 利用可能なエレベーター（稼働中で、割り当て要求数が少ないもの）
      const availableElevators = currentElevators.filter(elevator => 
        elevator.isWorking && elevator.assignedRequests.length < 3
      );

      console.log(`Available elevators for request ${request.id}:`, availableElevators);
      console.log(`Total elevators: ${currentElevators.length}, Working: ${currentElevators.filter(e => e.isWorking).length}`);
      console.log(`Elevator working status:`, currentElevators.map(e => `EV${e.id}: ${e.isWorking ? 'working' : 'fault'}`));

      if (availableElevators.length > 0) {
        // 段階7: フローチャートステップ更新（ステップ実行モード対応）
        if (isStepMode) {
          setStepQueue(prev => [...prev, 'exclude_faulty', 'calculate_scores']);
        } else {
          updateFlowchartStep('exclude_faulty');
          setTimeout(() => updateFlowchartStep('calculate_scores'), 500);
        }
        
        // スコア計算
        const scores = availableElevators.map(elevator => 
          calculateScore(elevator, request.floor, request.direction)
        );

        console.log('Scores for request', request.id, ':', scores);

        // スコア計算結果を表示用に保存
        setCurrentScores(scores);
        setCurrentScoringRequest(request);

        // 段階7: フローチャートステップ更新（ステップ実行モード対応）
        if (isStepMode) {
          setStepQueue(prev => [...prev, 'compare_scores']);
        } else {
          setTimeout(() => updateFlowchartStep('compare_scores'), 1000);
        }
        
        // 最高スコアのエレベーターを選択
        const bestScore = scores.reduce((max, score) => 
          score.totalScore > max.totalScore ? score : max
        );

        const selectedElevator = availableElevators.find(e => e.id === bestScore.elevatorId);
        if (selectedElevator) {
          console.log(`Assigning request ${request.id} to elevator ${selectedElevator.id}`);
          
          // 段階7: フローチャートステップ更新（ステップ実行モード対応）
          if (isStepMode) {
            setStepQueue(prev => [...prev, 'send_command']);
          } else {
            setTimeout(() => updateFlowchartStep('send_command'), 1500);
          }
          
          // 要求を処理中に変更し、エレベーターを割り当て
          setRequests(prev => prev.map(req => 
            req.id === request.id ? { ...req, status: 'processing', assignedElevator: selectedElevator.id } : req
          ));

          // エレベーターに要求を追加
          setElevators(prev => prev.map(elevator => {
            if (elevator.id === selectedElevator.id) {
              return {
                ...elevator,
                assignedRequests: [...elevator.assignedRequests, request.id]
              };
            }
            return elevator;
          }));

          // エレベーターを移動開始
          moveElevatorToRequest(selectedElevator.id, request);
        }
      } else {
        console.log('No available elevators for request', request.id);
      }
    });
  }, []);

  // 段階6: 定期的な要求割り当て（ステップモード対応）
  useEffect(() => {
    if (isStepMode) {
      // ステップモードの場合は自動実行しない
      return;
    }

    const assignmentInterval = setInterval(() => {
      assignRequestsToElevators();
    }, 1000); // 1秒間隔でチェック

    return () => clearInterval(assignmentInterval);
  }, [assignRequestsToElevators, isStepMode]);

  // 段階6: エレベーターを要求に向かって移動
  const moveElevatorToRequest = (elevatorId: number, request: Request) => {
    console.log(`Moving elevator ${elevatorId} to request ${request.id} at floor ${request.floor}`);
    
    // 段階7: フローチャートステップ更新
    updateFlowchartStep('start_movement');
    
    setElevators(prev => prev.map(elevator => {
      if (elevator.id === elevatorId) {
        console.log(`Setting elevator ${elevatorId} to move to floor ${request.floor}`);
        return {
          ...elevator,
          targetFloor: request.floor,
          isMoving: true,
          direction: request.floor > elevator.currentFloor ? 'up' : 'down'
        };
      }
      return elevator;
    }));

    setSelectedElevator(elevatorId);
  };

  // 段階4: エレベーター移動アニメーション（並列動作対応・ステップモード対応）
  useEffect(() => {
    if (isStepMode) {
      // ステップモードの場合は自動移動しない
      return;
    }

    const interval = setInterval(() => {
      setElevators(prev => prev.map(elevator => {
        if (elevator.isMoving && elevator.targetFloor !== undefined) {
          const currentFloor = elevator.currentFloor;
          const targetFloor = elevator.targetFloor;
          
          console.log(`Elevator ${elevator.id}: current=${currentFloor}, target=${targetFloor}`);
          
          if (currentFloor === targetFloor) {
            // 目標階に到着
            console.log(`Elevator ${elevator.id} arrived at floor ${targetFloor}`);
            
            // 要求完了処理を遅延実行
            setTimeout(() => {
              setRequests(currentRequests => {
                const completedRequest = currentRequests.find(req => 
                  req.assignedElevator === elevator.id && 
                  req.floor === targetFloor && 
                  req.status === 'processing'
                );
                
                if (completedRequest) {
                  completeRequest(completedRequest.id, elevator.id);
                }
                
                return currentRequests;
              });
            }, 100);
            
            // 次の目標を設定
            setTimeout(() => {
              setRequests(currentRequests => {
                const nextRequest = currentRequests.find(req => 
                  req.assignedElevator === elevator.id && 
                  req.status === 'processing'
                );
                
                if (nextRequest) {
                  console.log(`Elevator ${elevator.id} moving to next request at floor ${nextRequest.floor}`);
                  setElevators(currentElevators => currentElevators.map(e => {
                    if (e.id === elevator.id) {
                      return {
                        ...e,
                        targetFloor: nextRequest.floor,
                        direction: nextRequest.floor > currentFloor ? 'up' : 'down'
                      };
                    }
                    return e;
                  }));
                } else {
                  console.log(`Elevator ${elevator.id} stopping at floor ${currentFloor}`);
                  setElevators(currentElevators => currentElevators.map(e => {
                    if (e.id === elevator.id) {
                      return {
                        ...e,
                        isMoving: false,
                        direction: 'idle',
                        targetFloor: undefined
                      };
                    }
                    return e;
                  }));
                }
                
                return currentRequests;
              });
            }, 200);
            
            return elevator; // 現在の状態を維持
          } else {
            // 1階ずつ移動
            const newFloor = currentFloor < targetFloor ? currentFloor + 1 : currentFloor - 1;
            console.log(`Elevator ${elevator.id} moving from ${currentFloor} to ${newFloor}`);
            return {
              ...elevator,
              currentFloor: newFloor
            };
          }
        }
        return elevator;
      }));
    }, 2000); // 2秒間隔で移動

    return () => clearInterval(interval);
  }, []); // 依存関係を空にして無限ループを防ぐ

  // 段階6: 要求完了処理（並列動作対応）
  const completeRequest = useCallback((requestId: number, elevatorId: number) => {
    console.log(`Completing request ${requestId} by elevator ${elevatorId}`);
    
    setRequests(prev => prev.map(req => 
      req.id === requestId ? { ...req, status: 'completed' } : req
    ));

    // エレベーターから要求を削除
    setElevators(prev => prev.map(elevator => {
      if (elevator.id === elevatorId) {
        return {
          ...elevator,
          assignedRequests: elevator.assignedRequests.filter(id => id !== requestId)
        };
      }
      return elevator;
    }));

    // スコア計算結果をクリア
    setCurrentScores([]);
    setCurrentScoringRequest(null);

    // 次の要求を処理
    setTimeout(() => {
      assignRequestsToElevators();
    }, 1000);
  }, []);

  // 段階3: スコア計算関数
  const calculateScore = (elevator: Elevator, requestFloor: number, direction: string): ScoreResult => {
    try {
      // 距離点数: max(0, 70 - |現在階 - 要求階| × 10)
      const distanceScore = Math.max(0, 70 - Math.abs(elevator.currentFloor - requestFloor) * 10);
      
      // 方向点数: 同方向30点、逆方向0点
      const directionScore = (elevator.direction === direction) ? 30 : 0;
      
      // 負荷点数: max(0, 20 - 割り当て要求数 × 5)
      const loadScore = Math.max(0, 20 - elevator.assignedRequests.length * 5);
      
      const totalScore = distanceScore + directionScore + loadScore;
      
      console.log(`Score for EV${elevator.id}: distance=${distanceScore}, direction=${directionScore}, load=${loadScore}, total=${totalScore}`);
      
      return {
        elevatorId: elevator.id,
        distanceScore,
        directionScore,
        loadScore,
        totalScore
      };
    } catch (error) {
      console.error('Score calculation error:', error);
      return {
        elevatorId: elevator.id,
        distanceScore: 0,
        directionScore: 0,
        loadScore: 0,
        totalScore: 0
      };
    }
  };

  // 段階5: 呼び出し要求を状態に追加し、並列処理
  const handleFloorCall = (floor: number, direction: 'up' | 'down') => {
    console.log(`Floor ${floor} called for ${direction}`);
    
    // 段階7: フローチャートステップ更新
    updateFlowchartStep('call_received');
    
    const newRequest: Request = {
      id: nextRequestId,
      floor,
      direction,
      priority: 50, // 基本優先度50点
      timestamp: Date.now(),
      status: 'waiting',
      waitTime: 0,
      isEmergency: false
    };

    console.log('Adding new request:', newRequest);

    // 新しい要求が追加された時はスコア計算結果をクリア
    setCurrentScores([]);
    setCurrentScoringRequest(null);

    setRequests(prev => [...prev, newRequest]);
    setNextRequestId(prev => prev + 1);
    
    // フローチャートステップを進める（ステップ実行モード対応）
    if (isStepMode) {
      // ステップ実行モードの場合、キューに追加
      setStepQueue(prev => [
        ...prev,
        'record_info',
        'check_multiple',
        'analyze_requests',
        'determine_priority',
        'queue_registration'
      ]);
    } else {
      // 通常モードの場合、タイマーで実行
      setTimeout(() => updateFlowchartStep('record_info'), 500);
      setTimeout(() => updateFlowchartStep('check_multiple'), 1000);
      setTimeout(() => updateFlowchartStep('analyze_requests'), 1500);
      setTimeout(() => updateFlowchartStep('determine_priority'), 2000);
      setTimeout(() => updateFlowchartStep('queue_registration'), 2500);
    }
  };

  return (
    <div className="app-container">
      <div className="app-header">
        <h1 className="app-title">エレベーター制御システム</h1>
        <div className="header-controls">
          <div className="step-controls">
            <button 
              onClick={toggleStepMode} 
              className={`control-button ${isStepMode ? 'step-mode-active' : 'step-mode'}`}
            >
              {isStepMode ? 'ステップモード ON' : 'ステップモード OFF'}
            </button>
            {isStepMode && (
              <>
                <button 
                  onClick={nextStep} 
                  className="control-button step-next"
                  disabled={currentStepIndex >= stepQueue.length}
                >
                  次のステップ
                </button>
                <button 
                  onClick={resetSteps} 
                  className="control-button step-reset"
                >
                  ステップリセット
                </button>
              </>
            )}
          </div>
          <div className="system-controls">
            <button onClick={resetSystem} className="control-button reset">
              システムリセット
            </button>
            <button onClick={() => handleEmergencyCall(1, 'up')} className="control-button emergency">
              緊急停止
            </button>
          </div>
        </div>
      </div>
      
      <div className="main-content">
        {/* 建物表示 */}
        <div className="building-panel">
          <h2 className="panel-title">建物</h2>
          {[7,6,5,4,3,2,1].map(floor => (
            <div key={floor} className="floor-item">
              <span className="floor-number">{floor}階</span>
              {floor < 7 && (
                <button 
                  onClick={() => handleFloorCall(floor, 'up')}
                  className="call-button up"
                >
                  ↑
                </button>
              )}
              {floor > 1 && (
                <button 
                  onClick={() => handleFloorCall(floor, 'down')}
                  className="call-button down"
                >
                  ↓
                </button>
              )}
              {/* 段階6: 緊急ボタン */}
              <button 
                onClick={() => handleEmergencyCall(floor, 'up')}
                className="emergency-button"
                title="緊急呼び出し"
              >
                🚨
              </button>
            </div>
          ))}
        </div>
        
        {/* エレベーター表示 */}
        <div className="elevator-panel">
          <h2 className="panel-title">エレベーター</h2>
          <div className="elevator-building">
            {/* 階数表示 */}
            <div className="floor-labels">
              {[7,6,5,4,3,2,1].map(floor => (
                <div key={floor} className="floor-label">{floor}階</div>
              ))}
            </div>
            
            {/* エレベーター表示 */}
            {elevators.map(elevator => (
              <div key={elevator.id} className="elevator-shaft">
                <div className="elevator-shaft-label">EV{elevator.id}</div>
                {[7,6,5,4,3,2,1].map(floor => (
                  <div key={floor} className="elevator-floor">
                    {elevator.currentFloor === floor && (
                      <div className={`elevator-car ${elevator.isMoving ? 'elevator-moving' : ''} ${selectedElevator === elevator.id ? 'elevator-selected' : ''} ${!elevator.isWorking ? 'elevator-fault' : ''}`}>
                        <div className="elevator-car-info">
                          <div className="elevator-direction">
                            {elevator.direction === 'up' ? '↑' : elevator.direction === 'down' ? '↓' : '●'}
                          </div>
                          <div className="elevator-passengers">{elevator.passengers}人</div>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
                {/* デバッグ情報 */}
                <div className="elevator-debug">
                  <div>現在階: {elevator.currentFloor}階</div>
                  <div>状態: {elevator.isMoving ? '移動中' : '待機中'}</div>
                  <div>割り当て: {elevator.assignedRequests.length}件</div>
                  <div>方向: {elevator.direction}</div>
                  <div>目標階: {elevator.targetFloor || 'なし'}</div>
                  <div>表示確認: {elevator.currentFloor === 1 ? '1階に表示中' : '表示なし'}</div>
                </div>
                {/* 故障切り替えボタン */}
                <button 
                  onClick={() => toggleElevatorFault(elevator.id)}
                  className={`fault-button ${elevator.isWorking ? 'fault-normal' : 'fault-broken'}`}
                >
                  {elevator.isWorking ? '正常' : '故障'}
                </button>
              </div>
            ))}
          </div>
        </div>

        {/* 段階5: 待機キュー表示（更新） */}
        <div className="queue-panel">
          <h2 className="panel-title">待機キュー</h2>
          {requests.length === 0 ? (
            <div className="queue-empty">待機中の要求はありません</div>
          ) : (
            <div className="queue-list">
              {requests
                .filter(request => request.status === 'processing')
                .map(request => (
                  <div key={request.id} className={`queue-item processing ${request.isEmergency ? 'emergency' : ''}`}>
                    <div className="queue-info">
                      <span className="queue-floor">{request.floor}階</span>
                      <span className="queue-direction">{request.direction === 'up' ? '↑' : '↓'}</span>
                      <span className="queue-priority">優先度: {request.priority}</span>
                      <span className="queue-status">処理中 (EV{request.assignedElevator})</span>
                    </div>
                  </div>
                ))}
              {requests
                .filter(request => request.status === 'waiting')
                .sort((a, b) => b.priority - a.priority || b.waitTime - a.waitTime)
                .map(request => (
                  <div key={request.id} className={`queue-item ${request.isEmergency ? 'emergency' : ''}`}>
                    <div className="queue-info">
                      <span className="queue-floor">{request.floor}階</span>
                      <span className="queue-direction">{request.direction === 'up' ? '↑' : '↓'}</span>
                      <span className="queue-priority">優先度: {request.priority}</span>
                      <span className="queue-status">待機中 ({request.waitTime}秒)</span>
                    </div>
                  </div>
                ))}
            </div>
          )}
        </div>

        {/* 段階7: フローチャート連動表示 */}
        <div className="flowchart-panel">
          <div className="flowchart-header">
            <h2 className="panel-title">アルゴリズム実行状況</h2>
            {isStepMode && (
              <div className="step-info">
                <span className="step-status">
                  ステップ実行モード: {currentStepIndex + 1} / {stepQueue.length}
                </span>
                {currentStepIndex < stepQueue.length && (
                  <span className="next-step">
                    次のステップ: {flowchartSteps.find(s => s.id === stepQueue[currentStepIndex])?.title}
                  </span>
                )}
              </div>
            )}
          </div>
          <div className="flowchart-container">
            <div className="flowchart-group">
              <h3 className="flowchart-group-title">1. システム監視・呼び出し受付</h3>
              {flowchartSteps.filter(step => step.group === 'monitoring').map(step => (
                <div key={step.id} className={`flowchart-step ${currentFlowchartStep === step.id ? 'flowchart-active' : ''}`}>
                  <div className="flowchart-step-title">{step.title}</div>
                  <div className="flowchart-step-description">{step.description}</div>
                </div>
              ))}
            </div>
            
            <div className="flowchart-group">
              <h3 className="flowchart-group-title">2. 優先度決定アルゴリズム</h3>
              {flowchartSteps.filter(step => step.group === 'priority').map(step => (
                <div key={step.id} className={`flowchart-step ${currentFlowchartStep === step.id ? 'flowchart-active' : ''}`}>
                  <div className="flowchart-step-title">{step.title}</div>
                  <div className="flowchart-step-description">{step.description}</div>
                </div>
              ))}
            </div>
            
            <div className="flowchart-group">
              <h3 className="flowchart-group-title">3. スコア算出・エレベーター選択</h3>
              {flowchartSteps.filter(step => step.group === 'scoring').map(step => (
                <div key={step.id} className={`flowchart-step ${currentFlowchartStep === step.id ? 'flowchart-active' : ''}`}>
                  <div className="flowchart-step-title">{step.title}</div>
                  <div className="flowchart-step-description">{step.description}</div>
                </div>
              ))}
            </div>
            
            <div className="flowchart-group">
              <h3 className="flowchart-group-title">4. エレベーター運行制御</h3>
              {flowchartSteps.filter(step => step.group === 'control').map(step => (
                <div key={step.id} className={`flowchart-step ${currentFlowchartStep === step.id ? 'flowchart-active' : ''}`}>
                  <div className="flowchart-step-title">{step.title}</div>
                  <div className="flowchart-step-description">{step.description}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* 段階3: スコア計算結果表示 */}
        <div className="score-panel">
          <h2 className="panel-title">スコア計算結果</h2>
          {currentScores.length === 0 ? (
            <div className="score-empty">スコア計算結果はありません</div>
          ) : (
            <div>
              {currentScoringRequest && (
                <div className="score-request-info">
                  <strong>対象要求: {currentScoringRequest.floor}階 {currentScoringRequest.direction === 'up' ? '↑' : '↓'} (優先度: {currentScoringRequest.priority})</strong>
                </div>
              )}
              <div className="score-table">
                <div className="score-header">
                  <span>エレベーター</span>
                  <span>距離点</span>
                  <span>方向点</span>
                  <span>負荷点</span>
                  <span>合計点</span>
                </div>
                {currentScores.map(score => (
                  <div key={score.elevatorId} className={`score-row ${selectedElevator === score.elevatorId ? 'score-selected' : ''}`}>
                    <span className="score-elevator">EV{score.elevatorId}</span>
                    <span className="score-distance">{score.distanceScore}</span>
                    <span className="score-direction">{score.directionScore}</span>
                    <span className="score-load">{score.loadScore}</span>
                    <span className="score-total">{score.totalScore}</span>
                  </div>
                ))}
                {selectedElevator && (
                  <div className="score-selection-info">
                    <strong>選択されたエレベーター: EV{selectedElevator}</strong>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* 段階6: 統計情報表示 */}
        <div className="stats-panel">
          <h2 className="panel-title">統計情報</h2>
          <div className="stats-grid">
            <div className="stat-item">
              <div className="stat-label">総要求数</div>
              <div className="stat-value">{statistics.totalRequests}</div>
            </div>
            <div className="stat-item">
              <div className="stat-label">完了数</div>
              <div className="stat-value">{statistics.completedRequests}</div>
            </div>
            <div className="stat-item">
              <div className="stat-label">平均待機時間</div>
              <div className="stat-value">{statistics.averageWaitTime}秒</div>
            </div>
            <div className="stat-item">
              <div className="stat-label">緊急要求</div>
              <div className="stat-value emergency">{statistics.emergencyRequests}</div>
            </div>
            <div className="stat-item">
              <div className="stat-label">システム効率</div>
              <div className="stat-value">{statistics.systemEfficiency}%</div>
            </div>
          </div>
        </div>


      </div>
    </div>
  );
}

export default App;
