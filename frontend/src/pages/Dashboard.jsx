import React, { useState, useEffect, useRef } from 'react';
import { UploadCloud, Play, AlertTriangle, Trash2 } from 'lucide-react';
import api from '../services/api';
import { useToast } from '../context/ToastContext';
import AnomalyAlert from '../components/AnomalyAlert';

const Dashboard = () => {
    const { showToast } = useToast();
    const [videos, setVideos] = useState([]);
    const [selectedVideo, setSelectedVideo] = useState(null);
    const [uploading, setUploading] = useState(false);
    const [processing, setProcessing] = useState(false);
    const [liveFrame, setLiveFrame] = useState(null);
    const [activeAlert, setActiveAlert] = useState(null);
    const [analysisResults, setAnalysisResults] = useState(null);
    const [anomalies, setAnomalies] = useState([]);
    const [dismissedAnomalies, setDismissedAnomalies] = useState(() => {
        try { return JSON.parse(localStorage.getItem('dismissedAnomalies') || '[]'); } catch { return []; }
    });
    const fileInputRef = useRef(null);
    const wsRef = useRef(null);
    const alertTimerRef = useRef(null);

    useEffect(() => {
        fetchVideos();
        // Fetch anomalies on mount and every 60s
        const fetchAnomalies = () => {
            api.get('/stats/anomalies').then(res => setAnomalies(res.data)).catch(() => {});
        };
        fetchAnomalies();
        const interval = setInterval(fetchAnomalies, 60000);
        return () => clearInterval(interval);
    }, []);

    useEffect(() => {
        return () => {
            if (wsRef.current) wsRef.current.close();
            if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
        };
    }, [selectedVideo]);

    const fetchVideos = async () => {
        try {
            const res = await api.get('/videos');
            setVideos(res.data);
        } catch (error) {
            console.error("Failed to fetch videos:", error);
        }
    };

    const fetchAnalysisResults = async (videoId) => {
        try {
            const res = await api.get(`/videos/${videoId}/results`);
            setAnalysisResults(res.data);
        } catch (err) {
            console.error("Failed to fetch results", err);
        }
    };

    const handleUploadClick = () => fileInputRef.current?.click();

    const handleFileChange = async (e) => {
        const file = e.target.files?.[0];
        if (!file) return;

        if (!file.name.endsWith('.mp4')) {
            showToast("Only MP4 files are supported.", 'error');
            return;
        }

        const formData = new FormData();
        formData.append('file', file);

        setUploading(true);
        try {
            await api.post('/videos/upload', formData, {
                headers: { 'Content-Type': 'multipart/form-data' }
            });
            fetchVideos();
            showToast("Video uploaded successfully", 'success');
        } catch (err) {
            const msg = err.response?.data?.detail || "Failed to upload video";
            showToast(msg, 'error');
        } finally {
            setUploading(false);
            if (fileInputRef.current) fileInputRef.current.value = '';
        }
    };

    const handleDeleteVideo = async (e, videoId) => {
        e.stopPropagation();
        if (!window.confirm("Are you sure you want to delete this video?")) return;

        try {
            await api.delete(`/videos/${videoId}`);
            if (selectedVideo?.id === videoId) setSelectedVideo(null);
            fetchVideos();
            showToast("Video deleted", 'success');
        } catch (err) {
            showToast("Failed to delete video.", 'error');
        }
    };

    const handleProcessVideo = async (video) => {
        setSelectedVideo(video);
        setProcessing(true);
        setLiveFrame(null);
        setActiveAlert(null);
        setAnalysisResults(null);

        try {
            if (wsRef.current) wsRef.current.close();

            // Connect WebSocket FIRST, then start processing to avoid missing early frames
            const wsUrl = `ws://localhost:8000/ws/live/${video.id}`;
            const ws = new WebSocket(wsUrl);

            // Wait for WS to open before triggering processing
            await new Promise((resolve, reject) => {
                ws.onopen = resolve;
                ws.onerror = reject;
                setTimeout(reject, 5000); // 5s timeout
            });

            await api.post(`/videos/${video.id}/process`);

            ws.onmessage = (event) => {
                try {
                    const message = JSON.parse(event.data);

                    if (message.type === 'frame') {
                        setLiveFrame(`data:image/jpeg;base64,${message.data}`);
                    } else if (message.type === 'violation') {
                        // Real violation event from backend
                        setActiveAlert({
                            type: message.violation_type,
                            vehicle_type: message.vehicle_type,
                            license_plate: message.license_plate,
                            confidence: message.confidence_score?.toFixed(2),
                        });
                        if (alertTimerRef.current) clearTimeout(alertTimerRef.current);
                        alertTimerRef.current = setTimeout(() => setActiveAlert(null), 4000);
                    } else if (message.type === 'status' && message.data === 'completed') {
                        showToast("Analysis completed", 'success');
                        ws.close();
                    }
                } catch (e) {
                    console.error("WS parse error", e);
                }
            };

            ws.onerror = () => showToast("WebSocket connection error", 'error');

            ws.onclose = () => {
                setProcessing(false);
                fetchAnalysisResults(video.id);
                fetchVideos();
            };

            wsRef.current = ws;

        } catch (err) {
            const msg = err.response?.data?.detail || "Failed to start processing";
            showToast(msg, 'error');
            setProcessing(false);
        }
    };

    const handleDismissAnomaly = (idx) => {
        const updated = [...dismissedAnomalies, idx];
        setDismissedAnomalies(updated);
        localStorage.setItem('dismissedAnomalies', JSON.stringify(updated));
    };

    const visibleAnomalies = anomalies.filter((_, i) => !dismissedAnomalies.includes(i));

    return (
        <div className="p-8 h-full flex flex-col gap-6">
            {/* AI Alerts panel */}
            {visibleAnomalies.length > 0 && (
                <AnomalyAlert anomalies={visibleAnomalies} onDismiss={handleDismissAnomaly} />
            )}
            <div className="flex justify-between items-center bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                <div>
                    <h2 className="text-2xl font-bold text-slate-800">Traffic Monitoring</h2>
                    <p className="text-slate-500 mt-1">Upload and process CCTV footage for AI analysis.</p>
                </div>
                <div>
                    <input type="file" accept=".mp4" className="hidden" ref={fileInputRef} onChange={handleFileChange} />
                    <button
                        onClick={handleUploadClick}
                        disabled={uploading}
                        className="flex items-center gap-2 bg-blue-600 hover:bg-blue-700 text-white px-5 py-2.5 rounded-xl font-medium shadow-sm transition disabled:opacity-75"
                    >
                        <UploadCloud className="w-5 h-5" />
                        {uploading ? 'Uploading...' : 'Upload Video'}
                    </button>
                </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 flex-1 min-h-[500px]">
                {/* Video list */}
                <div className="bg-white rounded-2xl p-6 shadow-sm border border-slate-200 col-span-1 flex flex-col">
                    <h3 className="font-bold text-lg text-slate-800 mb-4 border-b border-slate-100 pb-3">Available Footage</h3>
                    <div className="flex-1 overflow-y-auto space-y-3 pr-2">
                        {videos.length === 0 ? (
                            <div className="text-center text-slate-500 py-8">No videos uploaded yet.</div>
                        ) : (
                            videos.map(video => (
                                <div
                                    key={video.id}
                                    className={`p-4 rounded-xl border transition cursor-pointer flex justify-between items-center ${selectedVideo?.id === video.id ? 'border-blue-500 bg-blue-50' : 'border-slate-200 hover:border-slate-300 hover:bg-slate-50'}`}
                                    onClick={() => !processing && setSelectedVideo(video)}
                                >
                                    <div className="truncate pr-4">
                                        <p className="font-medium text-slate-700 truncate">{video.filename}</p>
                                        <p className="text-xs text-slate-500 mt-1">{new Date(video.upload_date).toLocaleString()}</p>
                                    </div>
                                    <div className="flex items-center gap-3">
                                        <span className={`text-xs px-2 py-1 flex-shrink-0 rounded-full font-medium ${video.status === 'completed' ? 'bg-green-100 text-green-700' : video.status === 'processing' ? 'bg-amber-100 text-amber-700' : 'bg-slate-100 text-slate-700'}`}>
                                            {video.status}
                                        </span>
                                        <button
                                            onClick={(e) => handleDeleteVideo(e, video.id)}
                                            className="text-slate-400 hover:text-red-500 transition-colors p-1.5 hover:bg-red-50 rounded-lg"
                                        >
                                            <Trash2 className="w-4 h-4" />
                                        </button>
                                    </div>
                                </div>
                            ))
                        )}
                    </div>
                    {selectedVideo && !processing && (
                        <button
                            onClick={() => handleProcessVideo(selectedVideo)}
                            className="mt-6 w-full flex justify-center items-center gap-2 bg-emerald-600 hover:bg-emerald-700 text-white py-3 rounded-xl font-medium transition shadow-sm"
                        >
                            <Play className="w-5 h-5" /> Start YOLOv8 Analysis
                        </button>
                    )}
                </div>

                {/* Live feed */}
                <div className="bg-slate-900 rounded-2xl shadow-xl overflow-hidden col-span-1 lg:col-span-2 relative flex flex-col">
                    <div className="px-6 py-4 border-b border-slate-800 flex justify-between items-center bg-slate-900 z-10">
                        <div className="flex items-center gap-3">
                            <div className={`w-3 h-3 rounded-full ${processing ? 'bg-emerald-500 animate-pulse' : 'bg-slate-600'}`}></div>
                            <h3 className="font-bold text-white tracking-wide">Live AI Detection Feed</h3>
                        </div>
                        {processing && <span className="text-xs font-mono text-emerald-400 bg-emerald-400/10 px-3 py-1 rounded-full border border-emerald-400/20">ANALYZING</span>}
                    </div>

                    <div className="flex-1 bg-black relative flex items-center justify-center min-h-[400px]">
                        {liveFrame ? (
                            <img src={liveFrame} alt="Live processing frame" className="max-w-full max-h-full object-contain" />
                        ) : (
                            <div className="text-slate-600 flex flex-col items-center">
                                <Play className="w-16 h-16 mb-4 opacity-20" />
                                <p className="font-medium">{processing ? 'Starting extraction pipeline...' : 'Select a video and press start to view feed'}</p>
                            </div>
                        )}

                        {activeAlert && (
                            <div className="absolute top-6 right-6 bg-red-600/90 backdrop-blur-sm text-white px-5 py-4 rounded-xl shadow-2xl border border-red-500/50 flex items-start gap-4">
                                <AlertTriangle className="w-8 h-8 flex-shrink-0 text-red-200" />
                                <div>
                                    <h4 className="font-bold text-lg leading-tight uppercase tracking-wider">{activeAlert.type?.replace('_', ' ')}</h4>
                                    <p className="text-red-100 text-sm mt-1">Vehicle: {activeAlert.vehicle_type}</p>
                                    {activeAlert.license_plate && (
                                        <p className="text-red-100 text-sm">Plate: {activeAlert.license_plate}</p>
                                    )}
                                    <p className="text-red-100 text-sm">Confidence: {activeAlert.confidence}</p>
                                </div>
                            </div>
                        )}
                    </div>
                </div>
            </div>

            {!processing && analysisResults && (
                <div className="bg-white p-6 rounded-2xl shadow-sm border border-slate-200">
                    <h3 className="font-bold text-lg text-slate-800 mb-4 border-b border-slate-100 pb-3">AI Analysis Results</h3>
                    {analysisResults.length === 0 ? (
                        <p className="text-slate-500 text-center py-6">No violations detected in this footage.</p>
                    ) : (
                        <div className="overflow-x-auto">
                            <table className="min-w-full divide-y divide-slate-200">
                                <thead>
                                    <tr>
                                        <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase">Violation Type</th>
                                        <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase">Vehicle Class</th>
                                        <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase">Fine Amount</th>
                                        <th className="px-4 py-3 text-left text-xs font-medium text-slate-500 uppercase">AI Confidence</th>
                                    </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                    {analysisResults.map(result => (
                                        <tr key={result.id} className="hover:bg-slate-50">
                                            <td className="px-4 py-3">
                                                <span className="px-2.5 py-1 text-xs font-semibold rounded-full bg-red-100 text-red-700">
                                                    {result.type.replace('_', ' ')}
                                                </span>
                                            </td>
                                            <td className="px-4 py-3 text-sm font-medium text-slate-700">{result.vehicle_type}</td>
                                            <td className="px-4 py-3 text-sm font-bold text-slate-900">Rs. {result.fine_amount}</td>
                                            <td className="px-4 py-3 text-sm text-slate-500">{(result.confidence_score * 100).toFixed(1)}%</td>
                                        </tr>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    )}
                </div>
            )}
        </div>
    );
};

export default Dashboard;
