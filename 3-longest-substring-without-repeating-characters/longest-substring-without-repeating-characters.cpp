class Solution {
public:
    int lengthOfLongestSubstring(string s) {
        int left  = 0;
        int right = 0;
        int maxi = 0;

        unordered_set<char> st;

        for(right ; right<s.size(); right++){
            while(st.find(s[right]) != st.end()){
                st.erase(s[left]);
                left++;
            }

            st.insert(s[right]);

            int length = right - left +1;

            maxi = max(length , maxi);
        }

        return maxi;


        
    }
};